import { NodeOAuthClient } from '@atproto/oauth-client-node';
import { buildAtprotoLoopbackClientMetadata } from '@atproto/oauth-types';
import { writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';

const policy = 'com.atproto.personalspace.policy';
const xrpc = '/xrpc/com.atproto.space.';
const plc = 'https://plc.directory';

export function target(origin, did, type, key, operation) {
  const url = new URL(origin);
  if (url.protocol !== 'https:' || ![url.origin, url.origin + '/'].includes(origin)
      || !/^did:plc:[a-z2-7]{24}$/.test(did)
      || !/^(?:[a-z][a-z0-9-]*\.){2,}[a-z][a-zA-Z0-9]*$/.test(type) || type.length > 317
      || !/^[a-zA-Z0-9._~:-]{1,128}$/.test(key) || ['.', '..'].includes(key)
      || !['connect', 'create'].includes(operation)) throw new Error('Invalid Space target.');
  const params = new URLSearchParams({skey: key, action: 'read_self'});
  const create = operation === 'create';
  if (create) params.set('manage', 'create');
  return {
    origin: url.origin, did, type, key, create,
    scope: `atproto space:${type}?${params}`,
    modern: `at:space/${did}/${type}/${key}`,
    legacy: `at://${did}/space/${type}/${key}`,
  };
}

export function sameScope(expected, actual, did) {
  const canonical = value => {
    const parts = value?.trim().split(/\s+/);
    if (parts?.length !== 2 || !parts.includes('atproto')) return null;
    const permission = parts.find(part => part !== 'atproto');
    const split = permission.indexOf('?');
    if (split < 0) return null;
    const params = new URLSearchParams(permission.slice(split + 1));
    const authority = params.getAll('authority');
    if (authority.length > 1 || (authority.length && ![did, 'self'].includes(authority[0]))) return null;
    params.delete('authority');
    params.sort();
    return permission.slice(0, split) + '?' + params.toString();
  };
  return canonical(expected) !== null && canonical(expected) === canonical(actual);
}

async function lookup(t, request) {
  const get = async space => {
    const reply = await request(xrpc + 'getSpace?' + new URLSearchParams({space}));
    return [reply, await reply.json()];
  };
  let [reply, value] = await get(t.modern);
  if (reply.status === 400 && value.error === 'InvalidRequest') {
    [reply, value] = await get(t.legacy);
  }
  if ([400, 404].includes(reply.status) && value.error === 'SpaceNotFound') return null;
  if (!reply.ok || ![t.modern, t.legacy].includes(value.space) || value.policy?.$type !== policy) {
    throw new Error('The PDS did not verify the exact personal Space descriptor.');
  }
  return value.space;
}

export async function operate(t, request) {
  const existing = await lookup(t, request);
  if (!t.create) {
    if (!existing) throw new Error('The PDS explicitly reports the exact Space missing.');
    return {status:'connected', space:existing};
  }
  if (existing) throw new Error('The Space already exists. Run connect for this target.');
  try {
    const reply = await request(xrpc + 'createSpace', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({spaceType:t.type, skey:t.key, policy:{$type:policy}}),
    });
    const value = await reply.json();
    if (!reply.ok || ![t.modern, t.legacy].includes(value.space)) throw new Error();
    const space = await lookup(t, request);
    if (!space) throw new Error();
    return {status:'created', space};
  } catch {
    throw new Error('Create outcome could not be verified. Run connect for the same target before any further write.');
  }
}

const memory = map => ({
  async get(key) { return map.get(key); },
  async set(key, value) { map.set(key, value); },
  async del(key) { map.delete(key); },
});

export async function connectSession(t, {transport = globalThis.fetch, present}) {
  const states = new Map();
  const sessions = new Map();
  let sent = false;
  let verified = false;
  async function pinned(input, init) {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const plcRead = url.href === `${plc}/${encodeURIComponent(t.did)}` && request.method === 'GET';
    if (!plcRead && url.origin !== t.origin) throw new Error('OAuth or PDS origin changed.');
    if (request.method === 'POST' && url.pathname === xrpc + 'createSpace') {
      if (!verified || !t.create || sent) throw new Error('Space create dispatch was refused.');
      sent = true;
    }
    if (request.method === 'POST' && request.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
      const form = new URLSearchParams(await request.clone().text());
      if (form.get('grant_type') === 'refresh_token') throw new Error('This one-time grant does not refresh.');
    }
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(12000)]);
    const reply = await transport(new Request(request, {redirect:'error', credentials:'omit', signal}));
    if (reply.redirected || !reply.body) return reply;
    let size = 0;
    const body = reply.body.pipeThrough(new TransformStream({
      transform(bytes, controller) {
        size += bytes.length;
        if (size > 256 * 1024) throw new Error('Response exceeded the setup response limit.');
        controller.enqueue(bytes);
      },
    }));
    return new Response(body, {headers:reply.headers, status:reply.status, statusText:reply.statusText});
  }

  let accept;
  let fail;
  const callback = new Promise((resolve, reject) => { accept = resolve; fail = reject; });
  callback.catch(() => {});
  let listening;
  let used = false;
  const listener = createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    let url;
    try {
      url = new URL(req.url ?? '/', listening);
    } catch {
      res.writeHead(400).end('Invalid callback.');
      return;
    }
    if (req.method !== 'GET' || req.headers.host !== new URL(listening).host
        || url.origin !== listening || url.pathname !== '/callback' || used
        || url.searchParams.getAll('state').length !== 1
        || url.searchParams.getAll('iss').length !== 1
        || !states.has(url.searchParams.get('state'))
        || url.searchParams.get('iss') !== t.origin) {
      res.writeHead(400).end('Invalid callback.');
      return;
    }
    used = true;
    res.writeHead(200, {'Content-Type':'text/plain'}).end('Return to the local Crate setup.');
    accept(url.searchParams);
  });
  listener.listen(0, '127.0.0.1');
  const timer = setTimeout(() => fail(new Error('OAuth consent expired.')), 180000);
  try {
    await once(listener, 'listening');
    listening = `http://127.0.0.1:${listener.address().port}`;
    const client = new NodeOAuthClient({
      clientMetadata:buildAtprotoLoopbackClientMetadata({
        scope:t.scope, redirect_uris:[listening + '/callback'],
      }),
      stateStore:memory(states), sessionStore:memory(sessions), fetch:pinned,
      requestLock:async (_name, fn) => fn(),
    });
    const authorization = await client.authorize(t.did, {scope:t.scope});
    if (authorization.origin !== t.origin) throw new Error('Authorization endpoint differs from the PDS.');
    await present(authorization);
    const {session} = await client.callback(await callback);
    const grant = await session.getTokenInfo(false);
    if (grant.sub !== t.did || session.did !== t.did || grant.iss !== t.origin
        || new URL(grant.aud).href !== t.origin + '/' || !sameScope(t.scope, grant.scope, t.did)) {
      throw new Error('OAuth grant differs from the exact Space permissions.');
    }
    verified = true;
    return await operate(t, (path, init) => session.fetchHandler(path, init));
  } finally {
    clearTimeout(timer);
    listener.close();
    listener.closeAllConnections();
    states.clear();
    sessions.clear();
  }
}

async function main() {
  const [origin, did, type, key, operation, receipt] = process.argv.slice(2);
  const t = target(origin, did, type, key, operation);
  try {
    const result = await connectSession(t, {
      present: url => { console.error('Open this URL to grant the exact Space permissions:\n' + url.href); },
    });
    await writeFile(receipt, JSON.stringify({...result, did, pds:t.origin}) + '\n', {flag:'wx', mode:0o600});
    console.log('Verified Space setup. Receipt saved locally.');
  } catch (error) {
    const message = error.message.startsWith('Create outcome') || error.message.startsWith('The Space already')
      || error.message.startsWith('The PDS') ? error.message
      : 'Space setup could not be verified. If you authorized create, run connect for the same target before another write.';
    console.error(message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
