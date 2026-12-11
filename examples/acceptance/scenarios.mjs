import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { checkRecord, denied, repo, signIn, success } from './kit-client.mjs';

const createdAt = '2026-12-10T12:00:00.000Z';
const firstKey = '3mbyjror2u222';
const secondKey = '3mbyjror2u223';
const card = 'network.cosmik.card';
const book = 'buzz.bookhive.book';

function asRecord(collection, fields) {
  return { $type: collection, ...fields };
}

function article() {
  const url = 'https://example.com/article';
  return asRecord(card, {
    type: 'URL',
    url,
    content: { $type: card + '#urlContent', url },
    createdAt,
  });
}

function readingListBook() {
  return asRecord(book, {
    title: 'A Wizard of Earthsea',
    authors: ['Ursula K. Le Guin'],
    hiveId: 'earthsea',
    status: 'buzz.bookhive.defs#wantToRead',
    createdAt,
  });
}

async function publicRoundTrip(
  { config, actors },
  collection,
  record,
  rkey = firstKey,
) {
  const token = await signIn(config, actors.owner);
  const outsider = await signIn(config, actors.outsider);
  const query = { repo: actors.owner.did, collection, rkey };
  const body = { ...query, record, validate: false };
  await denied(repo(config, 'repo.createRecord', { token: outsider, body }));
  const written = await success(
    repo(config, 'repo.createRecord', { token, body }),
  );
  const read = await success(repo(config, 'repo.getRecord', { query }));
  checkRecord(read, written, record, actors.owner.did, collection, rkey);
  const listed = await success(
    repo(config, 'repo.listRecords', {
      query: { repo: query.repo, collection },
    }),
  );
  assert.deepEqual(
    listed.records.map(({ uri, cid }) => ({ uri, cid })),
    [{ uri: written.uri, cid: written.cid }],
  );
  return { uri: written.uri, cid: written.cid };
}

async function writeRead(f, space, author, reader, collection, rkey, value) {
  const written = await success(
    f.write(space, author, collection, rkey, value),
  );
  const stored = await success(f.read(space, reader, author, collection, rkey));
  checkRecord(
    stored,
    written,
    value,
    f.actors[author].did,
    collection,
    rkey,
    space,
  );
  return written;
}

export async function tabhoard(f) {
  await publicRoundTrip(f, card, article());
  await publicRoundTrip(f, book, readingListBook());
}

export async function planner(f) {
  const space = await f.create(
    'social.crate.planner.notebook',
    'owner',
    'self',
  );
  const collection = 'social.crate.planner.reflection';
  const record = asRecord(collection, {
    year: 2026,
    ritual: 'weekly',
    period: '2026-W50',
    answers: [
      { prompt: 'What went well?', answer: 'I finished the acceptance draft.' },
    ],
  });
  await writeRead(f, space, 'owner', 'owner', collection, firstKey, record);
  await denied(f.read(space, 'outsider', 'owner', collection, firstKey));
  await denied(f.write(space, 'outsider', collection, secondKey, record));
}

export async function projects(f) {
  const space = await f.create('social.crate.projects.boardSpace');
  const collection = 'social.crate.projects.event';
  const record = asRecord(collection, {
    event: {
      board: 'exercise',
      at: createdAt,
      change: {
        revision: 1,
        operation: { action: 'set_profile', title: 'Acceptance board' },
      },
    },
  });
  const written = await writeRead(
    f,
    space,
    'owner',
    'owner',
    collection,
    firstKey,
    record,
  );
  await denied(f.read(space, 'member', 'owner', collection, firstKey));
  await f.grant(space, 'owner', 'member', false);
  checkRecord(
    await success(f.read(space, 'member', 'owner', collection, firstKey)),
    written,
    record,
    f.actors.owner.did,
    collection,
    firstKey,
    space,
  );
  await denied(f.write(space, 'member', collection, secondKey, record));
  await denied(f.read(space, 'outsider', 'owner', collection, firstKey));
  await f.remove(space, 'owner', 'member');
  await denied(
    f.read(space, 'member', 'owner', collection, firstKey, { fresh: true }),
  );
  await f.revoke(space, 'owner', 'member', 'owner');
  await denied(f.read(space, 'member', 'owner', collection, firstKey));
  checkRecord(
    await success(f.read(space, 'owner', 'owner', collection, firstKey)),
    written,
    record,
    f.actors.owner.did,
    collection,
    firstKey,
    space,
  );
}

export async function chat(f) {
  const space = await f.create('chat.atagents.chat.space');
  const channels = 'chat.atagents.chat.channel';
  const messages = 'chat.atagents.chat.message';
  await f.grant(space, 'owner', 'member');
  const channel = await writeRead(
    f,
    space,
    'owner',
    'member',
    channels,
    firstKey,
    asRecord(channels, { name: 'Acceptance room', createdAt }),
  );
  const ref = (collection, rkey, { cid }) => ({
    space,
    author: f.actors.owner.did,
    collection,
    rkey,
    cid,
  });
  const channelRef = ref(channels, firstKey, channel);
  const human = asRecord(messages, {
    channel: channelRef,
    text: 'Human message',
    createdAt,
  });
  const first = await writeRead(
    f,
    space,
    'owner',
    'member',
    messages,
    firstKey,
    human,
  );
  const agent = asRecord(messages, {
    channel: channelRef,
    replyTo: ref(messages, firstKey, first),
    text: 'Agent reply',
    createdAt,
  });
  const reply = await writeRead(
    f,
    space,
    'member',
    'owner',
    messages,
    secondKey,
    agent,
  );
  // Recovery after an uncertain send looks up the original identity and key first.
  checkRecord(
    await success(f.read(space, 'member', 'member', messages, secondKey)),
    reply,
    agent,
    f.actors.member.did,
    messages,
    secondKey,
    space,
  );
  const transcript = await success(f.list(space, 'owner', 'member', messages));
  assert.deepEqual(transcript.records, [
    { collection: messages, rkey: secondKey, cid: reply.cid, value: agent },
  ]);
  await denied(f.read(space, 'outsider', 'owner', messages, firstKey));
  await denied(f.read(space, 'outsider', 'member', messages, secondKey));
  await denied(f.write(space, 'outsider', messages, secondKey, agent));
}

export async function collective(f) {
  const displayName = 'Acceptance book club';
  const group = await success(f.groups('create', 'owner', { displayName }));
  assert.equal(group.did, f.actors.owner.did);
  const directory = await success(f.groups('discover', 'outsider'));
  const discovered = directory.groups.find((row) => row.did === group.did);
  assert.equal(discovered?.about?.displayName, displayName);
  assert.equal(
    discovered.declaration,
    'at://' + group.did + '/org.atgrp.declaration/self',
  );
  await denied(f.groups('roster', 'member'));
  await denied(f.groups('roster', 'outsider'));
  for (let run = 0; run < 2; run++) {
    const joined = await success(f.groups('join', 'member'));
    assert.equal(joined.did, f.actors.member.did);
    assert.equal(joined.space, group.members);
    const roster = await success(f.groups('roster', 'member'));
    assert.equal(roster.authority, group.did);
    assert.deepEqual(
      roster.members.map((row) => row.did),
      [joined.did],
    );
    const [{ membership, confirmation }] = roster.members;
    assert.equal(
      membership.uri,
      joined.space + '/' + group.did + '/org.atgrp.membership/' + joined.did,
    );
    assert.equal(
      confirmation.uri,
      joined.space + '/' + joined.did + '/org.atgrp.confirmation/self',
    );
    assert.ok(membership.cid && confirmation.cid);
  }
  await denied(f.groups('roster', 'outsider'));
  await success(f.groups('remove', 'owner'));
  assert.deepEqual((await success(f.groups('roster', 'owner'))).members, []);
  await denied(f.groups('roster', 'member'));

  const type = 'app.collectivesocial.group.space';
  const collection = 'app.collectivesocial.group.agenda';
  const firstClub = await f.create(type, 'owner');
  const secondClub = await f.create(type, 'member');
  assert.notEqual(firstClub, secondClub);
  const bookRef = await publicRoundTrip(f, book, readingListBook());
  await writeRead(
    f,
    firstClub,
    'owner',
    'owner',
    collection,
    firstKey,
    asRecord(collection, {
      book: bookRef,
      sections: [{ id: 'first', name: 'First club selection' }],
    }),
  );
  await writeRead(
    f,
    secondClub,
    'member',
    'member',
    collection,
    firstKey,
    asRecord(collection, {
      book: bookRef,
      sections: [{ id: 'second', name: 'Second club selection' }],
    }),
  );
  await denied(f.read(firstClub, 'member', 'owner', collection, firstKey));
  await denied(f.read(secondClub, 'owner', 'member', collection, firstKey));
}

export async function familyPhotos(f) {
  const space = await f.create('app.example.family.album');
  const collection = 'app.example.family.photo';
  const routes = new Map([
    ['/album', 'Album opened'],
    ['/album/thumbnail', 'Synthetic thumbnail bytes'],
    ['/album/original', 'Synthetic original bytes'],
  ]);
  const record = asRecord(collection, { title: 'Picnic', createdAt });
  await writeRead(f, space, 'owner', 'owner', collection, firstKey, record);
  // The fixture authenticates the actor before dispatch. Each media request checks
  // current Space access, including direct requests that bypass the album page.
  async function open(path, actor) {
    const read = await f.read(space, actor, 'owner', collection, firstKey);
    if (!read.ok) {
      await denied(read);
      return new Response(null, {
        status: 403,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    assert.deepEqual(read.data.value, record);
    return new Response(routes.get(path), {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  async function check(actor, allowed) {
    for (const [path, payload] of routes) {
      const response = await open(path, actor);
      assert.equal(response.status, allowed ? 200 : 403);
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
      assert.equal(await response.text(), allowed ? payload : '');
    }
  }
  const invite = { id: randomUUID(), space, intendedDid: f.actors.member.did };
  let redeemed = false;
  async function accept(actor, id) {
    if (id !== invite.id || f.actors[actor].did !== invite.intendedDid)
      return 403;
    if (redeemed) return 409;
    await f.grant(invite.space, 'owner', actor, false);
    redeemed = true;
    return 204;
  }
  await check('member', false);
  assert.equal(await accept('outsider', invite.id), 403);
  assert.equal(await accept('member', invite.id), 204);
  assert.equal(await accept('member', invite.id), 409);
  await check('member', true);
  await check('outsider', false);
  await f.remove(space, 'owner', 'member');
  await f.revoke(space, 'owner', 'member', 'owner');
  await check('member', false);
  await check('owner', true);
}

export async function resolutionLeague(f) {
  const privateSpace = await f.create(
    'com.resolutionleague.personal',
    'member',
    'self',
  );
  const league = await f.create('com.resolutionleague.league');
  const collection = 'com.resolutionleague.goal';
  const text = 'Read for twenty minutes';
  const fields = { period: 'weekly', text, startsAt: createdAt, createdAt };
  const privateGoal = asRecord(collection, { ...fields, private: true });
  const sharedGoal = asRecord(collection, {
    ...fields,
    private: false,
    league,
  });
  await f.grant(league, 'owner', 'member');
  await writeRead(
    f,
    privateSpace,
    'member',
    'member',
    collection,
    firstKey,
    privateGoal,
  );
  await writeRead(
    f,
    league,
    'member',
    'owner',
    collection,
    firstKey,
    sharedGoal,
  );
  await denied(f.read(privateSpace, 'owner', 'member', collection, firstKey));
  await denied(f.read(league, 'outsider', 'member', collection, firstKey));
}

export async function custom(f) {
  const collection = 'app.example.garden.observation';
  await publicRoundTrip(
    f,
    collection,
    asRecord(collection, { text: 'First tomato flower', createdAt }),
  );
}
