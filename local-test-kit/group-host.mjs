import { broker, HttpError, xrpc } from './protocol.mjs';

const prefix = '/xrpc/org.atgrp.internal.';
const invalid = (message) =>
  new HttpError(400, { error: 'InvalidRequest', message });
const authRequired = () =>
  new HttpError(401, { error: 'AuthenticationRequired' });
const unavailable = () => new HttpError(400, { error: 'GroupNotFound' });
const cache = 'private, no-store';

function parameter(query, name, { optional = false, max = 256 } = {}) {
  const value = query[name];
  if (value === undefined && optional) return;
  if (typeof value !== 'string' || value.length > max)
    throw invalid('Invalid ' + name);
  return value;
}

function limit(query, fallback, max) {
  const value = parameter(query, 'limit', { optional: true, max: 3 });
  if (value === undefined) return fallback;
  if (!/^[1-9][0-9]*$/.test(value) || Number(value) > max)
    throw invalid('Invalid limit');
  return Number(value);
}

async function actorFor(instance, authorization, required = false) {
  if (!authorization && !required) return;
  const match = /^Bearer ([^\s,]+)$/i.exec(authorization ?? '');
  if (!match) throw authRequired();
  let session;
  try {
    session = await xrpc(instance, 'com.atproto.server.getSession', {
      token: match[1],
    });
  } catch (error) {
    if (error instanceof HttpError && error.status >= 400 && error.status < 500)
      throw authRequired();
    throw error;
  }
  if (!session?.did || session.active === false) throw authRequired();
  try {
    const { id, role } = await broker(instance, '/lease/actor', {
      did: session.did,
    });
    return { id, role, did: session.did, handle: session.handle };
  } catch (error) {
    if (error instanceof HttpError && error.body.error === 'LeaseActorNotFound')
      throw authRequired();
    throw error;
  }
}

const basic = ({ did, handle }) => ({ did, handle });

export function actorGroupPage(groups, size, after = '') {
  const matches = groups
    .filter((group) => group.did > after)
    .sort((first, second) =>
      first.did < second.did ? -1 : Number(first.did > second.did),
    );
  const page = matches.slice(0, size);
  return {
    groups: page,
    ...(matches.length > size && { cursor: page.at(-1).did }),
  };
}

export function installGroupHost(app, instance, groups) {
  function route(name, handler) {
    app.get(prefix + name, async (req, res) => {
      res.set('Cache-Control', cache);
      try {
        res.json(await handler(req));
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        if (error.status === 401) res.set('WWW-Authenticate', 'Bearer');
        res.status(error.status).json(error.body);
      }
    });
  }

  route('searchActors', async ({ query }) => {
    const q = parameter(query, 'q').trim().replace(/^@/, '').toLowerCase();
    const size = limit(query, 6, 25);
    if (q.length < 2) return { actors: [] };
    const rows = await groups.publicGroups((group) =>
      group.handle.toLowerCase().includes(q),
    );
    return {
      actors: rows
        .sort((a, b) => a.handle.localeCompare(b.handle))
        .slice(0, size)
        .map(basic),
    };
  });

  route('getGroup', async ({ query, headers }) => {
    const did = parameter(query, 'group');
    const actor = await actorFor(instance, headers.authorization);
    const group = (await groups.publicGroups((group) => group.did === did))[0];
    if (!group) throw unavailable();
    const view = basic(group);
    if (!actor) return { group: view };
    const [meta, member] = await Promise.all([
      groups.publicMeta(group),
      groups.isMember(group, actor),
    ]);
    return {
      group: { ...view, ...meta, viewer: { member, roles: [], actions: [] } },
    };
  });

  route('getActorGroups', async ({ query, headers }) => {
    const actor = await actorFor(instance, headers.authorization, true);
    const asked = parameter(query, 'actor');
    if (
      asked !== actor.did &&
      asked.toLowerCase().replace(/^@/, '') !== actor.handle?.toLowerCase()
    ) {
      throw new HttpError(403, {
        error: 'Forbidden',
        message: 'Only the authenticated actor can list their groups',
      });
    }
    const size = limit(query, 50, 100);
    const after = parameter(query, 'cursor', { optional: true });
    if (after !== undefined && !/^did:[a-z0-9]+:[a-zA-Z0-9._:%-]+$/.test(after))
      throw invalid('Invalid cursor');
    const rows = await groups.publicGroups((group) => group.id === actor.id);
    const views = [];
    for (const group of rows) {
      if (!(await groups.isMember(group, actor))) continue;
      const { displayName } = await groups.publicMeta(group);
      views.push({ ...basic(group), displayName });
    }
    return actorGroupPage(views, size, after);
  });
}
