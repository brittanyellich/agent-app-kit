// Local "already seen" state for the FieldNotes chat check. No network, no tokens.
// read_chat returns {author, name, createdAt, text} with no message id, so a
// message is keyed by a hash of those three fields.
//
//   node seen.mjs pick <state.json> <vault> <channel> <agent-did> [@handle] < read_chat.json
//   node seen.mjs mark <state.json> <vault> <channel> <key>...
//
// pick prints {"baseline":bool,"messages":[{key,author,name,createdAt,text,mentioned}]}.
// The first pick for a channel records everything as seen and returns nothing, so
// history is never answered. mark records keys only after a reply was sent or a
// message was deliberately skipped. A failed run leaves messages unseen.
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, realpathSync, unlinkSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// read_chat returns at most the last 50 messages of a channel, and every key in a
// channel's list comes from that channel. A key is evicted only after 450 newer
// keys, so its message has already left read_chat's window and cannot reappear.
const KEEP = 500

// Two messages from one author with the same timestamp and text count as one.
// That is an exact duplicate, so answering it once is the intended behaviour.
export function key({ author, createdAt, text }) {
  return createHash('sha256').update(JSON.stringify([author, createdAt, text])).digest('hex').slice(0, 32)
}

function slot(state, vault, channel) {
  const id = JSON.stringify([vault, channel])
  return (state.channels ??= {})[id] ??= { seen: [] }
}

function valid(m) {
  return m && typeof m.author === 'string' && typeof m.createdAt === 'string' && typeof m.text === 'string'
}

export function pick(state, vault, channel, agent, messages, handle) {
  if (!Array.isArray(messages) || !messages.every(valid)) throw Error('Unexpected read_chat output')
  const first = !state.channels?.[JSON.stringify([vault, channel])]
  const s = slot(state, vault, channel)
  const seen = new Set(s.seen)
  if (first) {
    s.seen = [...seen, ...messages.map(key)].slice(-KEEP)
    return { baseline: true, messages: [] }
  }
  const mention = handle && new RegExp('(^|[^\\w.-])' + handle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w.-])', 'i')
  const fresh = messages
    .filter((m, i) => m.author !== agent && !seen.has(key(m)) && messages.findIndex(o => key(o) === key(m)) === i)
    .map(m => ({ key: key(m), author: m.author, name: m.name, createdAt: m.createdAt, text: m.text,
      mentioned: Boolean(mention && mention.test(m.text)) }))
  // The agent's own messages are never candidates, so record them now.
  s.seen = [...seen, ...messages.filter(m => m.author === agent).map(key)].filter((k, i, a) => a.indexOf(k) === i).slice(-KEEP)
  return { baseline: false, messages: fresh }
}

export function mark(state, vault, channel, keys) {
  if (!keys.every(k => /^[0-9a-f]{32}$/.test(k))) throw Error('Unexpected key')
  const s = slot(state, vault, channel)
  s.seen = [...new Set([...s.seen, ...keys])].slice(-KEEP)
}

function load(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')) } catch (e) { if (e.code === 'ENOENT') return {}; throw e }
}

function save(file, state) {
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 })
  renameSync(tmp, file)
}

// Each command reloads, changes and saves the state under an exclusive lock, so
// overlapping runs never overwrite each other's keys. A lock is never broken
// automatically: if it outlives the short wait, the run stops and reports it.
export function locked(file, work) {
  const lock = file + '.lock'
  const token = `${process.pid}-${randomUUID()}`
  for (let tries = 0; ; tries++) {
    try { writeFileSync(lock, token, { flag: 'wx', mode: 0o600 }); break } catch (e) {
      if (e.code !== 'EEXIST') throw e
      if (tries >= 100) throw Error(`State is locked by another run. If no run is active, delete ${lock}`)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
  try { return work() } finally {
    try { if (readFileSync(lock, 'utf8') === token) unlinkSync(lock) } catch {}
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [command, file, vault, channel, ...rest] = process.argv.slice(2)
  if (!file || !vault || !channel) throw Error('Usage: see the header of seen.mjs')
  if (command === 'pick') {
    const [agent, handle] = rest
    if (!agent?.startsWith('did:')) throw Error('Pass the agent DID')
    const messages = JSON.parse(readFileSync(0, 'utf8'))
    const out = locked(file, () => {
      const state = load(file)
      const result = pick(state, vault, channel, agent, messages, handle)
      save(file, state)
      return result
    })
    process.stdout.write(JSON.stringify(out) + '\n')
  } else if (command === 'mark') {
    locked(file, () => {
      const state = load(file)
      mark(state, vault, channel, rest)
      save(file, state)
    })
  } else {
    throw Error('Unknown command')
  }
}
