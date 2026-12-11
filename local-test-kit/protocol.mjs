export const loopback = '127.0.0.1';
export const idPattern = /^[a-zA-Z0-9_-]{1,80}$/;

export class HttpError extends Error {
  constructor(status, body) {
    super(body.message ?? body.error ?? `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

export async function request(origin, path, { body, token, query, method } = {}) {
  const url = new URL(path, origin);
  if (url.origin !== origin || url.protocol !== 'http:' || url.hostname !== loopback) {
    throw new Error('Expected an HTTP URL on the instance loopback origin');
  }
  if (query) url.search = new URLSearchParams(query);
  const response = await fetch(url, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    redirect: 'error',
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await response.text();
  const result = text ? JSON.parse(text) : null;
  if (!response.ok) throw new HttpError(response.status, result ?? {});
  return result;
}

export function xrpc(instance, method, options) {
  return request(instance.pds, `/xrpc/${method}`, options);
}

export function broker(instance, path, body) {
  return request(instance.broker, path, { body, token: instance.control });
}

export function login(instance, account) {
  return xrpc(instance, 'com.atproto.server.createSession', {
    body: { identifier: account.handle, password: account.password },
  });
}

export async function* pages(instance, method, query, key) {
  let cursor;
  do {
    const page = await xrpc(instance, method, {
      query: { ...query, ...(cursor && { cursor }) },
    });
    yield* page[key];
    cursor = page.cursor;
  } while (cursor);
}
