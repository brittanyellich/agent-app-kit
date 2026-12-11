import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { actorGroupPage } from '../../local-test-kit/group-host.mjs';
import {
  denied,
  fixture,
  loopback,
  repo,
  signIn,
  success,
} from './kit-client.mjs';

const { values } = parseArgs({
  options: {
    kit: { type: 'string' },
    collective: { type: 'string' },
    'resolution-league': { type: 'string' },
  },
});
assert.ok(
  values.kit && (values.collective || values['resolution-league']),
  'Supply --kit DESCRIPTOR and at least one of --collective CHECKOUT or --resolution-league CHECKOUT',
);
const config = JSON.parse(await readFile(values.kit, 'utf8'));
const origin = loopback(config.groupHost).origin;
const load = (root, path) => import(pathToFileURL(resolve(root, path)));
const local = await fixture(config, 'group-host');
const other = await fixture(config, 'group-host-other');
await denied(local.groups('create', 'outsider'));
const group = await success(
  local.groups('create', 'owner', { displayName: 'Kit book club' }),
);
const otherGroup = await success(
  other.groups('create', 'owner', { displayName: 'Other book club' }),
);
await denied(local.groups('join', 'outsider'));
const { owner, member, outsider } = local.actors;
const unleasedId = randomUUID();
const unleased = await success(
  repo(config, 'server.createAccount', {
    body: {
      handle: `guest-${unleasedId.slice(0, 12)}.vlpds.test`,
      email: `${unleasedId}@example.com`,
      password: randomUUID(),
    },
  }),
);
const tokens = new Map(
  await Promise.all(
    [owner, member, outsider, other.actors.outsider].map(async (actor) => [
      actor.did,
      await signIn(config, actor),
    ]),
  ),
);
const memberToken = tokens.get(member.did);
const outsiderToken = tokens.get(outsider.did);

function rpc(method, params, token) {
  const url = new URL('/xrpc/org.atgrp.internal.' + method, origin);
  url.search = new URLSearchParams(params);
  return fetch(url, {
    headers: token ? { authorization: 'Bearer ' + token } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
}

async function result(pending, status = 200) {
  const response = await pending;
  assert.equal(response.status, status);
  return response.json();
}

const memberships = (actor, token, options) =>
  rpc('getActorGroups', { actor, ...options }, token);
assert.equal(
  (await result(memberships(unleased.did, unleased.accessJwt), 401)).error,
  'AuthenticationRequired',
);
assert.deepEqual(await result(rpc('searchActors', { q: owner.handle })), {
  actors: [{ did: group.did, handle: owner.handle }],
});
const found = await result(rpc('searchActors', { q: 'owner', limit: '1' }));
assert.equal(found.actors.length, 1);
assert.match(found.actors[0].handle, /owner/);
assert.deepEqual(await result(rpc('getGroup', { group: group.did })), {
  group: { did: group.did, handle: owner.handle },
});
assert.equal(
  (await result(rpc('getGroup', { group: member.did }), 400)).error,
  'GroupNotFound',
);
assert.equal(
  (await result(memberships(member.did), 401)).error,
  'AuthenticationRequired',
);
assert.equal(
  (await result(memberships(member.did, 'invalid'), 401)).error,
  'AuthenticationRequired',
);
assert.equal(
  (await result(memberships(member.did, outsiderToken), 403)).error,
  'Forbidden',
);
assert.deepEqual(await result(memberships(member.did, memberToken)), {
  groups: [],
});
const ownerToken = tokens.get(owner.did);
const ownerView = await result(
  rpc('getGroup', { group: group.did }, ownerToken),
);
assert.equal(ownerView.group.viewer.member, true);
assert.deepEqual(await result(memberships(owner.did, ownerToken)), {
  groups: [
    { did: group.did, handle: owner.handle, displayName: 'Kit book club' },
  ],
});

await success(local.groups('join', 'member'));
const profile = {
  did: group.did,
  handle: owner.handle,
  displayName: 'Kit book club',
};
const view = await result(rpc('getGroup', { group: group.did }, memberToken));
assert.equal(view.group.viewer.member, true);
assert.equal(view.group.displayName, profile.displayName);
assert.equal(
  (await result(rpc('getGroup', { group: group.did }, outsiderToken))).group
    .viewer.member,
  false,
);
assert.deepEqual(
  await result(memberships(member.handle, memberToken, { limit: '1' })),
  { groups: [profile] },
);
assert.deepEqual(
  await result(memberships(member.did, memberToken, { cursor: group.did })),
  { groups: [] },
);
assert.equal(
  (await result(memberships(member.did, memberToken, { limit: '101' }), 400))
    .error,
  'InvalidRequest',
);
assert.equal(
  (await result(memberships(member.did, memberToken, { cursor: 'junk' }), 400))
    .error,
  'InvalidRequest',
);
assert.deepEqual(await result(memberships(outsider.did, outsiderToken)), {
  groups: [],
});
assert.deepEqual(
  await result(
    memberships(
      other.actors.outsider.did,
      tokens.get(other.actors.outsider.did),
    ),
  ),
  { groups: [] },
);

// Exercise the multi-result cursor transition independently of the kit's one-group-per-lease seeding.
const ordered = [{ did: group.did }, { did: otherGroup.did }].sort((a, b) =>
  a.did < b.did ? -1 : 1,
);
const page = actorGroupPage([...ordered].reverse(), 1);
assert.deepEqual(page, { groups: [ordered[0]], cursor: ordered[0].did });
assert.deepEqual(actorGroupPage(ordered, 1, page.cursor), {
  groups: [ordered[1]],
});

const appMemberships = [];
if (values.collective) {
  const { groupDirectory, membershipScope } = await load(
    values.collective,
    'src/group-directory.mjs',
  );
  const host = { origin, audience: 'did:web:localhost#atgrp' };
  const directory = groupDirectory({
    listings: new Map([[group.did, host]]),
    credential: async ({ actor, audience, method }) => {
      assert.equal(audience, host.audience);
      assert.equal(method, 'org.atgrp.internal.getActorGroups');
      return tokens.get(actor);
    },
  });
  const read = (actor) =>
    directory.memberships({
      actor: actor.did,
      subjectType: 'person',
      scopes: [membershipScope],
    });
  assert.deepEqual(await read(member), {
    incomplete: false,
    groups: [
      { id: profile.did, name: profile.displayName, handle: profile.handle },
    ],
  });
  assert.deepEqual(await read(outsider), { incomplete: false, groups: [] });
  await assert.rejects(
    directory.memberships({
      actor: member.did,
      subjectType: 'person',
      scopes: [],
    }),
    { status: 403 },
  );
  appMemberships.push(async () =>
    assert.deepEqual(await read(member), { incomplete: false, groups: [] }),
  );
  console.log('PASS actual Collective groupDirectory client');
}

if (values['resolution-league']) {
  const [{ createTestApp }, { memberGroups, searchPublicGroups }] =
    await Promise.all([
      load(values['resolution-league'], 'api/src/testing/app.ts'),
      load(values['resolution-league'], 'api/src/group-directory.ts'),
    ]);
  const app = createTestApp();
  const host = { origin, audience: 'did:web:localhost#atgrp' };
  app.deps.searchGroups = (q) => searchPublicGroups(host, q);
  app.deps.listMemberGroups = (actor) =>
    memberGroups(host, actor, {
      fetch(path) {
        const url = new URL(path, config.pds);
        assert.equal(url.pathname, '/xrpc/com.atproto.server.getServiceAuth');
        assert.equal(url.searchParams.get('aud'), host.audience);
        assert.equal(
          url.searchParams.get('lxm'),
          'org.atgrp.internal.getActorGroups',
        );
        // The local credential boundary supplies a real PDS session token instead of hosted service auth.
        return Promise.resolve(Response.json({ token: tokens.get(actor) }));
      },
    });
  const memberSession = await app.signIn(member.did);
  const outsiderSession = await app.signIn(outsider.did);
  const me = (headers) => app.app.request('/me/groups', { headers });
  assert.equal((await me()).status, 401);
  assert.deepEqual(await result(me(memberSession.headers)), {
    configured: true,
    groups: [
      { did: profile.did, name: profile.displayName, handle: profile.handle },
    ],
  });
  assert.deepEqual(await result(me(outsiderSession.headers)), {
    configured: true,
    groups: [],
  });
  assert.deepEqual(
    await result(
      app.app.request('/groups/search?q=' + encodeURIComponent(owner.handle), {
        headers: outsiderSession.headers,
      }),
    ),
    [
      {
        did: group.did,
        handle: owner.handle,
        url: origin + '/g/' + owner.handle,
      },
    ],
  );
  appMemberships.push(async () =>
    assert.deepEqual(await result(me(memberSession.headers)), {
      configured: true,
      groups: [],
    }),
  );
  console.log('PASS actual Resolution League app routes and Group Host client');
}

await denied(local.groups('remove', 'outsider'));
await success(local.groups('remove', 'owner'));
assert.deepEqual(await result(memberships(member.did, memberToken)), {
  groups: [],
});
for (const check of appMemberships) await check();
console.log(
  'PASS live Group Host public search, identity, membership, removal and pagination',
);
