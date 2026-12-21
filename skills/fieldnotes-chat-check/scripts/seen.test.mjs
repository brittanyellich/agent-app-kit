import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pick, mark, key } from './seen.mjs'

const agent = 'did:plc:' + 'a'.repeat(24)
const person = 'did:plc:' + 'b'.repeat(24)
const msg = (author, createdAt, text) => ({ author, name: author === agent ? 'Agent' : 'Pat', createdAt, text })
const history = [msg(person, '2026-12-21T10:00:00Z', 'old question @otto.example'), msg(agent, '2026-12-21T10:01:00Z', 'old answer')]

test('first pick records history as seen and returns nothing', () => {
  const state = {}
  assert.deepEqual(pick(state, 'v', 'general', agent, history), { baseline: true, messages: [] })
  assert.deepEqual(pick(state, 'v', 'general', agent, history).messages, [])
})

test('new messages from others are returned once marked, never again', () => {
  const state = {}
  pick(state, 'v', 'general', agent, history)
  const next = [...history, msg(person, '2026-12-21T11:00:00Z', 'hi @otto.example?'), msg(agent, '2026-12-21T11:01:00Z', 'mine')]
  const { messages } = pick(state, 'v', 'general', agent, next, '@otto.example')
  assert.equal(messages.length, 1)
  assert.equal(messages[0].mentioned, true)
  assert.equal(pick(state, 'v', 'general', agent, next, '@otto.example').messages.length, 1, 'unmarked stays unseen')
  mark(state, 'v', 'general', [messages[0].key])
  assert.equal(pick(state, 'v', 'general', agent, next, '@otto.example').messages.length, 0)
})

test('identical text at a different time is a different message', () => {
  const state = {}
  pick(state, 'v', 'general', agent, [])
  const a = msg(person, '2026-12-21T11:00:00Z', 'ping'), b = msg(person, '2026-12-21T11:05:00Z', 'ping')
  assert.equal(pick(state, 'v', 'general', agent, [a, b]).messages.length, 2)
  assert.notEqual(key(a), key(b))
})

test('mentions need a whole handle', () => {
  const state = {}
  pick(state, 'v', 'c', agent, [])
  const texts = ['@otto.example hi', 'hey @OTTO.example', 'x@otto.example.com', '@otto.examples', 'no mention']
  const got = pick(state, 'v', 'c', agent, texts.map((t, i) => msg(person, `2026-12-21T12:0${i}:00Z`, t)), '@otto.example')
  assert.deepEqual(got.messages.map(m => m.mentioned), [true, true, false, false, false])
})

test('channels and vaults are tracked separately', () => {
  const state = {}
  pick(state, 'v', 'general', agent, [])
  const m = msg(person, '2026-12-21T11:00:00Z', 'hi')
  mark(state, 'v', 'general', [key(m)])
  assert.deepEqual(pick(state, 'v', 'design', agent, [m]), { baseline: true, messages: [] })
  assert.deepEqual(pick(state, 'w', 'general', agent, [m]), { baseline: true, messages: [] })
})

test('state is bounded and malformed input is refused', () => {
  const state = {}
  pick(state, 'v', 'c', agent, [])
  mark(state, 'v', 'c', Array.from({ length: 600 }, (_, i) => i.toString(16).padStart(32, '0')))
  assert.equal(state.channels['["v","c"]'].seen.length, 500)
  assert.throws(() => pick(state, 'v', 'c', agent, [{ author: person, text: 'no time' }]))
  assert.throws(() => pick(state, 'v', 'c', agent, { not: 'an array' }))
  assert.throws(() => mark(state, 'v', 'c', ['../x']))
})

test('CLI picks, marks and keeps a private state file', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'chat-check-')), 'state.json')
  const run = (args, input) => spawnSync(process.execPath, [new URL('./seen.mjs', import.meta.url).pathname, ...args], { input, encoding: 'utf8' })
  assert.equal(JSON.parse(run(['pick', file, 'v', 'general', agent], JSON.stringify(history)).stdout).baseline, true)
  const next = JSON.stringify([...history, msg(person, '2026-12-21T11:00:00Z', 'hello')])
  const { messages } = JSON.parse(run(['pick', file, 'v', 'general', agent], next).stdout)
  assert.equal(messages.length, 1)
  assert.equal(run(['mark', file, 'v', 'general', messages[0].key]).status, 0)
  assert.deepEqual(JSON.parse(run(['pick', file, 'v', 'general', agent], next).stdout).messages, [])
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.notEqual(run(['pick', file, 'v', 'general', 'not-a-did'], next).status, 0)
  assert.ok(!readFileSync(file, 'utf8').includes('hello'), 'state holds hashes, not message text')
})

test('concurrent marks from separate processes are all kept', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'chat-check-')), 'state.json')
  const script = new URL('./seen.mjs', import.meta.url).pathname
  const { spawn } = await import('node:child_process')
  const keys = Array.from({ length: 12 }, (_, i) => (i + 1).toString(16).padStart(32, '0'))
  await Promise.all(keys.map((k, i) => new Promise((done, fail) => {
    spawn(process.execPath, [script, 'mark', file, 'v', i % 2 ? 'a' : 'b', k]).on('exit', code => code === 0 ? done() : fail(code))
  })))
  const state = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(state.channels['["v","a"]'].seen.length + state.channels['["v","b"]'].seen.length, 12)
})

test('an exact duplicate in one read is returned once', () => {
  const state = {}
  pick(state, 'v', 'c', agent, [])
  const m = msg(person, '2026-12-21T11:00:00Z', 'hi @otto.example')
  assert.equal(pick(state, 'v', 'c', agent, [m, { ...m }], '@otto.example').messages.length, 1)
})

test('a held lock stops the command and is never broken', async () => {
  const { writeFileSync } = await import('node:fs')
  const file = join(mkdtempSync(join(tmpdir(), 'chat-check-')), 'state.json')
  writeFileSync(file + '.lock', 'someone-else')
  const r = spawnSync(process.execPath, [new URL('./seen.mjs', import.meta.url).pathname, 'mark', file, 'v', 'c', '0'.repeat(32)], { encoding: 'utf8' })
  assert.notEqual(r.status, 0)
  assert.match(r.stderr, /locked by another run/)
  assert.equal(readFileSync(file + '.lock', 'utf8'), 'someone-else')
})
