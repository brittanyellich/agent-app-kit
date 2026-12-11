import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export function loopback(value) {
  const url = new URL(value);
  assert.equal(url.protocol, 'http:');
  assert.ok(
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
    'expected a loopback service',
  );
  assert.equal(url.origin, value, 'expected a bare service origin');
  return url;
}

export async function request(origin, path, { token, body, query } = {}) {
  const url = new URL(path, loopback(origin));
  assert.equal(url.origin, origin);
  if (query) url.search = new URLSearchParams(query);
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await fetch(url, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  });
  const raw = await response.text();
  let data;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(path + ' returned non-JSON HTTP ' + response.status);
    }
  }
  return { ok: response.ok, status: response.status, data, path };
}

export async function success(pending) {
  const { ok, status, data, path } = await pending;
  assert.ok(ok, path + ' returned HTTP ' + status + ' ' + (data?.error ?? ''));
  return data;
}

export async function denied(pending) {
  const { status, data, path } = await pending;
  // A crash or a missing record/route does not establish authorization enforcement.
  assert.ok(
    [400, 401, 403].includes(status),
    path + ' expected denial, got HTTP ' + status,
  );
  assert.match(
    data?.error ?? '',
    /auth|permission|forbidden|denied|access|member|grant|credential|revok|policy|scope/i,
  );
  assert.equal(data?.value, undefined);
}

export async function fixture(config, name) {
  assert.ok(config.control, 'kit descriptor needs a control credential');
  const id = name + '-' + randomUUID();
  const broker = (path, body) =>
    request(config.broker, path, {
      token: config.control,
      body: { id, ...body },
    });
  const actors = await success(broker('/lease', {}));
  assert.equal(
    new Set(['owner', 'member', 'outsider'].map((role) => actors[role].did))
      .size,
    3,
  );
  const groups = (action, role, fields) =>
    request(new URL(config.mcp).origin, '/groups', {
      token: config.control,
      body: { id, action, role, ...fields },
    });
  const space = (action, role, fields) =>
    broker('/space', { action, role, ...fields });
  const create = async (spaceType, role = 'owner', skey = 'exercise') =>
    (await success(space('create', role, { spaceType, skey }))).uri;
  const recordFields = (space, collection, rkey) => ({
    space,
    collection,
    rkey,
  });
  const write = (spaceUri, role, collection, rkey, record) =>
    space('write', role, {
      ...recordFields(spaceUri, collection, rkey),
      record,
    });
  const read = (
    spaceUri,
    reader,
    author,
    collection,
    rkey,
    { fresh = false } = {},
  ) =>
    space('read', reader, {
      ...recordFields(spaceUri, collection, rkey),
      repo: actors[author].did,
      fresh,
    });
  const list = (spaceUri, reader, author, collection) =>
    space('list', reader, {
      space: spaceUri,
      collection,
      repo: actors[author].did,
    });
  const revoke = (spaceUri, owner, member, author) =>
    success(
      space('revoke', owner, {
        space: spaceUri,
        member,
        repo: actors[author].did,
      }),
    );
  const grant = (spaceUri, owner, role, write = true) =>
    success(
      space('members', owner, {
        space: spaceUri,
        members: [{ did: actors[role].did, read: true, write }],
      }),
    );
  const remove = (spaceUri, owner, role) =>
    success(
      space('remove', owner, { space: spaceUri, dids: [actors[role].did] }),
    );
  return {
    config,
    actors,
    groups,
    create,
    write,
    read,
    list,
    grant,
    remove,
    revoke,
  };
}

export function repo(config, method, options) {
  return request(config.pds, '/xrpc/com.atproto.' + method, options);
}

export async function signIn(config, actor) {
  const session = await success(
    repo(config, 'server.createSession', {
      body: { identifier: actor.handle, password: actor.password },
    }),
  );
  assert.equal(session.did, actor.did);
  assert.ok(session.accessJwt, 'session returned no access credential');
  return session.accessJwt;
}

export function checkRecord(
  stored,
  written,
  value,
  author,
  collection,
  rkey,
  space,
) {
  assert.ok(written.cid, 'write returned no CID');
  assert.equal(stored.cid, written.cid);
  assert.equal(stored.uri, written.uri);
  const prefix = space ? space + '/' : 'at://';
  assert.equal(stored.uri, prefix + author + '/' + collection + '/' + rkey);
  assert.deepEqual(stored.value, value);
}
