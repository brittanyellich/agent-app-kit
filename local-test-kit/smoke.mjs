import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { localMcpClient } from './mcp-client.mjs';
import { broker, HttpError, login, pages, request, xrpc } from './protocol.mjs';

const executable = fileURLToPath(new URL('./kit.mjs', import.meta.url));
const run = promisify(execFile);
const prefix = `smoke-${randomUUID()}`;
const cli = async (command, name, ...args) => JSON.parse(
  (await run(process.execPath, [executable, command, name, ...args])).stdout,
);
const load = async path => JSON.parse(await readFile(path, 'utf8'));
const rejects = (promise, status, error) => assert.rejects(promise,
  value => value instanceof HttpError && value.status === status && value.body.error === error);

async function accountsAndRepos(instance) {
  const lease = id => broker(instance, '/lease', { id });
  const [a, duplicate, other] = await Promise.all([lease('repo'), lease('repo'), lease('space')]);
  assert.equal(a.owner.did, duplicate.owner.did);
  assert.equal(new Set([a.owner, a.member, a.outsider, other.owner, other.member, other.outsider]
    .map(account => account.did)).size, 6);
  assert.deepEqual(await broker(instance, '/lease/actor', { did: a.member.did }), { id: 'repo', role: 'member' });
  await rejects(broker(instance, '/lease/actor', { did: 'did:plc:absent' }), 404, 'LeaseActorNotFound');
  const owner = await login(instance, a.owner);
  const outsider = await login(instance, a.outsider);
  const collection = 'app.local.fixture.note';
  const fields = { repo: a.owner.did, collection, rkey: 'smoke' };
  const write = (action, text, token = owner.accessJwt) => xrpc(instance, `com.atproto.repo.${action}Record`, {
    token, body: { ...fields, ...(text && { record: { $type: collection, text }, validate: false }) },
  });
  const read = () => xrpc(instance, 'com.atproto.repo.getRecord', { query: fields });
  const failed = await write('create', 'wrong author', outsider.accessJwt).catch(error => error);
  assert.ok(failed instanceof HttpError && [400, 401, 403].includes(failed.status));
  const created = await write('create', 'initial');
  assert.equal((await read()).cid, created.cid);
  assert.equal((await read()).value.text, 'initial');
  const updated = await write('put', 'updated');
  assert.notEqual(updated.cid, created.cid);
  const found = [];
  for await (const record of pages(instance, 'com.atproto.repo.listRecords', { repo: a.owner.did, collection }, 'records')) {
    found.push(record.uri);
  }
  assert.deepEqual(found, [updated.uri]);
  const handle = await xrpc(instance, 'com.atproto.identity.resolveHandle', { query: { handle: a.owner.handle } });
  assert.equal(handle.did, a.owner.did);
  await write('delete');
  await rejects(read(), 400, 'RecordNotFound');
  return other;
}

async function spaces(instance, actors) {
  const id = actors.id;
  const spaceType = 'app.local.fixture.space';
  const collection = 'app.local.fixture.note';
  const call = (role, action, fields) => broker(instance, '/space', { id, role, action, ...fields });
  const { uri: space } = await call('owner', 'create', { spaceType, skey: 'private' });
  const input = { space, repo: actors.owner.did, collection, rkey: 'private' };
  const record = { $type: collection, text: 'private note' };
  const created = await call('owner', 'write', { ...input, record });
  await rejects(call('outsider', 'read', input), 400, 'UserNotAuthorized');
  await rejects(call('outsider', 'write', { ...input, record }), 403, 'SpaceWriteDenied');
  await rejects(call('outsider', 'members', {
    space, members: [{ did: actors.outsider.did, read: true, write: true }],
  }), 403, 'NotSpaceAuthority');
  await rejects(call('member', 'remove', { space, dids: [actors.owner.did] }), 403, 'NotSpaceAuthority');
  await rejects(call('outsider', 'checkMember', { space, member: 'member' }), 403, 'NotSpaceAuthority');
  await call('owner', 'members', { space, members: [{ did: actors.member.did, read: true, write: false }] });
  assert.deepEqual(await call('owner', 'checkMember', { space, member: 'member' }), { read: true, write: false });
  assert.equal((await call('member', 'read', input)).cid, created.cid);
  await rejects(call('member', 'write', { ...input, record }), 403, 'SpaceWriteDenied');
  await call('owner', 'members', { space, members: [{ did: actors.member.did, read: true, write: true }] });
  const memberWrite = await call('member', 'write', { ...input, record });
  assert.equal((await call('owner', 'read', { ...input, repo: actors.member.did })).cid, memberWrite.cid);
  await call('owner', 'remove', { space, dids: [actors.member.did] });
  assert.deepEqual(await call('owner', 'checkMember', { space, member: 'member' }), { read: false, write: false });
  await rejects(call('member', 'read', { ...input, fresh: true }), 400, 'UserNotAuthorized');
  await rejects(call('member', 'revoke', { space, member: 'member' }), 403, 'NotSpaceAuthority');
  await call('owner', 'revoke', { space, member: 'member' });
  await rejects(call('member', 'read', input), 401, 'CredentialRevoked');
  await rejects(call('member', 'put', { ...input, record }), 403, 'SpaceWriteDenied');
  assert.deepEqual((await call('owner', 'read', input)).value, record);
}

async function groups(instance) {
  const id = 'groups';
  const invoke = (action, role, fields) => request(new URL(instance.mcp).origin, '/groups', {
    token: instance.control, body: { id, action, role, ...fields },
  });
  const created = await invoke('create', 'owner', { displayName: 'Local reading group' });
  const discovered = await invoke('discover', 'outsider');
  assert.equal(discovered.groups.find(group => group.did === created.did).about.displayName, 'Local reading group');
  const member = await invoke('join', 'member');
  assert.equal((await invoke('roster', 'member')).members[0].did, member.did);
  await rejects(invoke('roster', 'outsider'), 400, 'UserNotAuthorized');
  await invoke('remove', 'owner');
  assert.deepEqual((await invoke('roster', 'owner')).members, []);
  await rejects(invoke('roster', 'member'), 400, 'UserNotAuthorized');
}

async function mcp(instance, account, other) {
  const url = new URL(instance.mcp);
  const challenge = await fetch(url, { method: 'POST' });
  assert.equal(challenge.status, 401);
  assert.match(challenge.headers.get('www-authenticate'), /resource_metadata/);
  const session = localMcpClient(instance, account);
  let client = await session.connect();
  try {
    assert.deepEqual((await client.listTools()).tools.map(tool => tool.name).sort(), ['echo', 'read_note', 'save_note', 'whoami']);
    const result = await client.callTool({ name: 'whoami', arguments: {} });
    assert.equal(result.structuredContent?.did, account.did);
    const key = 'mcp-note';
    const text = 'written through authenticated MCP';
    const noteArgs = { key, text };
    const saved = await client.callTool({ name: 'save_note', arguments: noteArgs });
    assert.equal(saved.isError, undefined);
    const query = { repo: account.did, collection: 'app.local.fixture.note', rkey: key };
    const stored = await xrpc(instance, 'com.atproto.repo.getRecord', { query });
    assert.equal(stored.uri, saved.structuredContent?.uri);
    assert.equal(stored.cid, saved.structuredContent?.cid);
    assert.equal(stored.value.text, text);
    const outsider = await localMcpClient(instance, other).connect();
    try {
      for (const name of ['save_note', 'read_note']) {
        const args = { key, repo: account.did, ...(name === 'save_note' && { text: 'unauthorized' }) };
        try {
          const denied = await outsider.callTool({ name, arguments: args });
          assert.equal(denied.isError, true);
          assert.match(denied.content[0].text, /authenticated account/);
        } catch (error) {
          assert.match(error.message, /authenticated account/);
        }
      }
    } finally {
      await outsider.close();
    }
    assert.equal((await xrpc(instance, 'com.atproto.repo.getRecord', { query })).cid, stored.cid);
    const old = session.tokens();
    await request(url.origin, '/control/expire', { token: instance.control, body: { token: old.access_token } });
    assert.equal((await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${old.access_token}` } })).status, 401);
    await client.close();
    client = await session.connect({ allowConsent: false });
    const refreshed = session.tokens();
    assert.ok(refreshed.access_token !== old.access_token && refreshed.refresh_token !== old.refresh_token);
    const reconnected = await client.callTool({ name: 'read_note', arguments: { key } });
    assert.equal(reconnected.structuredContent?.cid, stored.cid);
    const post = (path, fields) => fetch(new URL(path, url), {
      method: 'POST', body: new URLSearchParams({ client_id: session.registration().client_id, ...fields }),
    });
    const rotate = refresh_token => post('/token', { grant_type: 'refresh_token', refresh_token });
    assert.equal((await rotate(old.refresh_token)).status, 400);
    assert.equal((await post('/revoke', { token: refreshed.refresh_token })).status, 200);
    assert.equal((await rotate(refreshed.refresh_token)).status, 400);
    assert.equal((await fetch(url, {
      method: 'POST', headers: { Authorization: `Bearer ${refreshed.access_token}`,
        'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name: 'save_note', arguments: { key, text: 'revoked write' } } }),
    })).status, 401);
    assert.equal((await xrpc(instance, 'com.atproto.repo.getRecord', { query })).cid, stored.cid);
  } finally {
    await client.close();
  }
}

const stopped = async instance => {
  for (const url of [`${instance.pds}/xrpc/_health`, instance.broker, instance.mcp]) {
    await assert.rejects(fetch(url, { signal: AbortSignal.timeout(2000) }), { name: 'TypeError' });
  }
};

let primaryError;
try {
  const [started, same, isolated] = await Promise.all([
    cli('start', prefix), cli('start', prefix), cli('start', `${prefix}-other`),
  ]);
  assert.equal(started.generation, same.generation);
  assert.notEqual(started.pds, isolated.pds);
  assert.equal(started.control, undefined);
  assert.equal((await stat(started.descriptor)).mode & 0o777, 0o600);
  assert.equal((await cli('status', prefix)).generation, started.generation);
  const instance = await load(started.descriptor);
  const leaseOutput = await cli('lease', prefix, 'repo');
  assert.equal(leaseOutput.actors.owner.password, undefined);
  assert.equal((await stat(leaseOutput.credentials)).mode & 0o777, 0o600);
  assert.equal((await fetch(new URL('/lease', instance.broker), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"id":"space"}',
  })).status, 401);
  const actors = await accountsAndRepos(instance);
  await spaces(instance, actors);
  await groups(instance);
  await mcp(instance, actors.owner, actors.outsider);
  const independent = await broker(await load(isolated.descriptor), '/lease', { id: 'space' });
  assert.notEqual(independent.owner.did, actors.owner.did);
  await Promise.all([cli('reset', prefix), cli('reset', prefix)]);
  await stopped(instance);
  assert.equal((await cli('status', `${prefix}-other`)).running, true);
  const fresh = await cli('start', prefix);
  assert.notEqual(fresh.generation, started.generation);
  const newInstance = await load(fresh.descriptor);
  assert.notEqual((await broker(newInstance, '/lease', { id: 'space' })).owner.did, actors.owner.did);
  await cli('reset', prefix);
  await stopped(newInstance);
  console.log('PASS lifecycle, account leases, public XRPC, private Spaces, Groups and authenticated MCP');
} catch (error) {
  primaryError = error;
  throw error;
} finally {
  const cleanup = await Promise.allSettled([cli('reset', prefix), cli('reset', `${prefix}-other`)]);
  const errors = cleanup.filter(result => result.status === 'rejected').map(result => result.reason);
  if (errors.length && !primaryError) throw new AggregateError(errors, 'Instance cleanup failed');
  for (const error of errors) console.error(`Instance cleanup also failed: ${error.message}`);
}
