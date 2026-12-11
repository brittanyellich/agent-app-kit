// Record profile from atmospheregroups.org/spec at 6bb0f3a81381722e627432a0d3473cc12e31f0a1.
// The coordinator below supplies local policy; records and membership grants live in vlPDS.
import { broker, HttpError, login, pages, xrpc } from './protocol.mjs';

const declaration = 'org.atgrp.declaration';
const about = 'org.atgrp.about';
const config = 'org.atgrp.config';
const membership = 'org.atgrp.membership';
const confirmation = 'org.atgrp.confirmation';

export function createGroups(instance) {
  const groups = new Map();
  const pending = new Map();
  const accounts = id => broker(instance, '/lease', { id });
  const space = (id, role, action, args) => broker(instance, '/space', { id, role, action, ...args });
  const put = (id, role, uri, collection, rkey, properties) => space(id, role, 'put', {
    space: uri, collection, rkey, record: { $type: collection, ...properties },
  });

  async function create(id, displayName) {
    const lease = await accounts(id);
    const group = groups.get(id) ?? { did: lease.owner.did, handle: lease.owner.handle };
    groups.set(id, group);
    group.meta ??= (await space(id, 'owner', 'create', {
      spaceType: 'org.atgrp.meta', skey: 'self', publicRead: true,
    })).uri;
    group.members ??= (await space(id, 'owner', 'create', {
      spaceType: 'org.atgrp.members', skey: 'self',
    })).uri;
    await put(id, 'owner', group.meta, about, 'self', { displayName });
    await put(id, 'owner', group.meta, config, 'self', { joinPolicy: 'invite' });
    const session = await login(instance, lease.owner);
    await xrpc(instance, 'com.atproto.repo.putRecord', { token: session.accessJwt, body: {
      repo: group.did, collection: declaration, rkey: 'self', record: { $type: declaration }, validate: false,
    } });
    return group;
  }

  async function discover(id, role) {
    const discovered = [];
    for await (const repo of pages(instance, 'com.atproto.sync.listRepos', { limit: 100 }, 'repos')) {
      let record;
      try {
        record = await xrpc(instance, 'com.atproto.repo.getRecord', {
          query: { repo: repo.did, collection: declaration, rkey: 'self' },
        });
      } catch (error) {
        if (error instanceof HttpError && error.body.error === 'RecordNotFound') continue;
        throw error;
      }
      if (record.value.$type !== declaration) continue;
      const owned = groups.get(id);
      const row = { did: repo.did, declaration: record.uri };
      if (owned?.did === repo.did && owned.meta) {
        const meta = await space(id, role, 'read', {
          space: owned.meta, repo: repo.did, collection: about, rkey: 'self',
        });
        Object.assign(row, { meta: owned.meta, about: meta.value });
      }
      discovered.push(row);
    }
    return { groups: discovered };
  }

  async function run({ id, action, role = 'member', displayName = 'Local group' }) {
    if (!['owner', 'member', 'outsider'].includes(role)) throw new HttpError(400, { error: 'InvalidRole' });
    const requiredRole = { create: 'owner', join: 'member', remove: 'owner' }[action];
    if (typeof requiredRole === 'string' && role !== requiredRole) throw new HttpError(403, { error: 'Forbidden' });
    if (action === 'create') {
      if (typeof displayName !== 'string' || !displayName.trim() || [...displayName].length > 64) {
        throw new HttpError(400, { error: 'InvalidDisplayName' });
      }
      return create(id, displayName);
    }
    if (action === 'discover') return discover(id, role);
    if (!['join', 'remove', 'roster'].includes(action)) throw new HttpError(400, { error: 'InvalidGroupAction' });
    const group = groups.get(id);
    if (!group?.members) throw new HttpError(404, { error: 'GroupNotFound' });
    const { member } = await accounts(id);
    const target = group.members;
    if (action === 'join') {
      await space(id, 'owner', 'members', { space: target, members: [{ did: member.did, read: true, write: true }] });
      const createdAt = new Date().toISOString();
      await put(id, 'owner', target, membership, member.did, { roles: [], createdAt });
      await put(id, 'member', target, confirmation, 'self', { createdAt });
      return { did: member.did, space: target };
    }
    if (action === 'remove') {
      await space(id, 'owner', 'remove', { space: target, dids: [member.did] });
      try {
        await space(id, 'owner', 'revoke', { space: target, member: 'member' });
      } catch (error) {
        if (!(error instanceof HttpError && error.body.error === 'NoIssuedCredential')) throw error;
      }
      await space(id, 'owner', 'delete', { space: target, collection: membership, rkey: member.did });
      return { did: member.did, space: target };
    }
    const list = await space(id, role, 'list', {
      space: target, repo: group.did, collection: membership, fresh: true,
    });
    const members = [];
    for (const record of list.records) {
      if (record.rkey !== member.did) continue;
      try {
        const confirmed = await space(id, role, 'read', {
          space: target, repo: member.did, collection: confirmation, rkey: 'self',
        });
        members.push({ did: member.did, membership: { ...record, uri: `${target}/${group.did}/${record.collection}/${record.rkey}` }, confirmation: confirmed });
      } catch (error) {
        if (!(error instanceof HttpError && error.body.error === 'RecordNotFound')) throw error;
      }
    }
    return { authority: group.did, members };
  }

  async function dispatch(input) {
    const id = input?.id;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) {
      throw new HttpError(400, { error: 'InvalidLeaseId' });
    }
    const previous = pending.get(id) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() => run(input));
    pending.set(id, next);
    try {
      return await next;
    } finally {
      if (pending.get(id) === next) pending.delete(id);
    }
  }

  return {
    dispatch,
    async publicGroups(include = () => true) {
      const published = [];
      for (const [id, group] of groups) {
        if (!include({ id, ...group })) continue;
        let record;
        try {
          record = await xrpc(instance, 'com.atproto.repo.getRecord', {
            query: { repo: group.did, collection: declaration, rkey: 'self' },
          });
        } catch (error) {
          if (error instanceof HttpError && error.body.error === 'RecordNotFound') continue;
          throw error;
        }
        if (record.value?.$type === declaration) published.push({ id, ...group });
      }
      return published;
    },
    async publicMeta(group) {
      const read = collection => space(group.id, 'owner', 'read', {
        space: group.meta, repo: group.did, collection, rkey: 'self',
      });
      const [profile, settings] = await Promise.all([read(about), read(config)]);
      return { displayName: profile.value.displayName, joinPolicy: settings.value.joinPolicy };
    },
    async isMember(group, actor) {
      if (actor.id !== group.id) return false;
      if (actor.did === group.did) return true;
      if (actor.role !== 'member') return false;
      const args = { space: group.members };
      const grant = await space(group.id, 'owner', 'checkMember', { ...args, member: actor.role });
      if (!grant.read) return false;
      try {
        const [entry, receipt] = await Promise.all([
          space(group.id, 'owner', 'read', { ...args, repo: group.did, collection: membership, rkey: actor.did }),
          space(group.id, 'owner', 'read', { ...args, repo: actor.did, collection: confirmation, rkey: 'self' }),
        ]);
        return entry.value?.$type === membership && receipt.value?.$type === confirmation;
      } catch (error) {
        if (error instanceof HttpError && error.body.error === 'RecordNotFound') return false;
        throw error;
      }
    },
  };
}
