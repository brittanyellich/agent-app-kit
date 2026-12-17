// node --test templates/for-agents/   (Node 22+, no dependencies)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_ERRORS, DEFAULT_ORDER, FIXTURE as TEMPLATE, RATE_LIMIT_WITH_RETRY_AFTER, TABHOARD_EXAMPLE,
  assertConfigured, authServerMetadataUrl, forAgentsBlock, llmsTxt, metadataPaths, protectedResourceMetadata, serverInstructions, unauthorized,
} from './render.mjs'

// The template's lifetimes are placeholders; tests fill them like an app would.
const FIXTURE = { ...TEMPLATE, accessTokenLifetime: '1 hour', refresh: 'refresh tokens last 30 days without use; renewing resets it', ignoresUnknownQuery: true }
const ALL = { ...FIXTURE, limits: '60 tool calls a minute per connection', docsUrl: 'https://notes.example/docs/agents' }
const SURFACES = [forAgentsBlock, llmsTxt, serverInstructions]
const HOSTILE = '"><script>alert(1)</script><img src=x onerror=alert(1)>'
const META = 'https://notes.example/.well-known/oauth-protected-resource/mcp'

test('every surface states the same facts and rules', () => {
  for (const f of SURFACES) {
    const s = f(ALL)
    for (const want of ['https://notes.example/.well-known/oauth-protected-resource', META, 'notes:read', '1 hour', '30 days', 'whoami', 'never re-post', 'codemode=false', '60 tool calls', 'https://notes.example/oauth/register', 'invalid_client']) {
      assert.ok(s.includes(want), `${f.name} lacks ${want}`)
    }
  }
  for (const f of [forAgentsBlock, llmsTxt]) assert.ok(f(ALL).includes('https://notes.example/mcp'))
})

test('llms.txt has the expected sections; docs link only when set, in angle brackets', () => {
  const txt = llmsTxt(ALL)
  assert.match(txt, /^# Example Notes\n\n> /)
  for (const h of ['## For agents', '## Rules', '## More']) assert.ok(txt.includes(h), h)
  assert.ok(txt.includes('[Agent docs](<https://notes.example/docs/agents>)'))
  assert.ok(!llmsTxt(FIXTURE).includes('## More'))
  assert.ok(!forAgentsBlock(FIXTURE).includes('Agent docs'))
  assert.ok(!('resource_documentation' in protectedResourceMetadata(FIXTURE)))
})

test('placeholders: nothing renders until the app sets its lifetimes', () => {
  assert.throws(() => assertConfigured(TEMPLATE), /ACCESS_TOKEN_LIFETIME.*REFRESH_POLICY/)
  for (const f of [...SURFACES, protectedResourceMetadata, unauthorized]) assert.throws(() => f(TEMPLATE), TypeError)
})

test('DCR copy only when DCR is enabled; otherwise the app says how to get a client ID', () => {
  const c = { ...FIXTURE, registration: { dcr: false, how: 'use the client ID metadata document URL as your client_id' } }
  for (const f of SURFACES) {
    const s = f(c)
    assert.ok(!s.includes('Dynamic Client Registration') && !s.includes('invalid_client'), f.name)
    assert.ok(s.includes('client ID metadata document'), f.name)
  }
  assert.throws(() => llmsTxt({ ...FIXTURE, registration: { dcr: true, endpoint: '/oauth/register' } }), TypeError, 'endpoint must be absolute')
  assert.throws(() => llmsTxt({ ...FIXTURE, registration: { dcr: false } }), TypeError)
  assert.throws(() => llmsTxt({ ...FIXTURE, registration: null }), TypeError)
})

test('renewal copy only when a refresh token is issued; deadline wording is the app\'s own', () => {
  for (const f of SURFACES) {
    const s = f({ ...FIXTURE, refresh: null })
    assert.match(s, /No refresh token is issued/)
    assert.ok(!s.includes('Renewal:'))
  }
  const planner = { ...FIXTURE, refresh: 'a refresh family has a fixed deadline 30 days from issuance; renewing never extends it' }
  for (const f of SURFACES) assert.ok(f(planner).includes('fixed deadline 30 days from issuance'))
})

test('limits are optional', () => {
  for (const f of SURFACES) assert.ok(!/Limits/.test(f(FIXTURE)), f.name)
})

test('Retry-After appears only where the server sends it', () => {
  for (const f of SURFACES) assert.ok(!f(FIXTURE).includes('Retry-After'), f.name)
  const sends = { ...FIXTURE, errors: [...DEFAULT_ERRORS.slice(0, 3), RATE_LIMIT_WITH_RETRY_AFTER] }
  for (const f of SURFACES) assert.ok(f(sends).includes('Retry-After'), f.name)
  assert.throws(() => llmsTxt({ ...FIXTURE, errors: [{ status: 429, meaning: 'slow', action: 'wait for Retry-After' }] }), /only where the server sends it/)
})

test('error rows are per app: TabHoard 403 is a cross-origin refusal; app-native codes are allowed', () => {
  const tab = { ...FIXTURE, ...TABHOARD_EXAMPLE }
  for (const f of SURFACES) {
    const s = f(tab)
    assert.match(s, /403: a cross-origin browser request was refused/)
    assert.ok(!s.includes('signed in but not allowed'))
    assert.match(s, /15 minutes/)
    assert.match(s, /45 days absolute/)
  }
  const projects = { ...FIXTURE, errors: [DEFAULT_ERRORS[0], { status: 403, code: 'not_member', meaning: 'you are not a member of this board', action: 'ask the owner to add you' }, DEFAULT_ERRORS[2]] }
  for (const f of SURFACES) assert.match(f(projects), /403 (`|<code>)not_member(`|<\/code>): you are not a member/)
  assert.throws(() => llmsTxt({ ...FIXTURE, errors: [{ status: 403, code: 'Not Member', meaning: 'x', action: 'y' }] }), TypeError)
  assert.throws(() => llmsTxt({ ...FIXTURE, errors: [{ status: 200, meaning: 'x', action: 'y' }] }), TypeError)
})

test('conflict guidance: 409 re-read by default', () => {
  for (const f of SURFACES) assert.match(f(FIXTURE), /409: the state changed since you last read it\. Re-read, then decide again/)
})

test('initialize instructions follow the app\'s order', () => {
  const ins = serverInstructions({ ...ALL, order: ['firstCall', 'purpose', 'rules'] })
  const lines = ins.split('\n')
  assert.match(lines[0], /^First call: `whoami`/)
  assert.match(lines[1], /^Purpose: /)
  assert.ok(!ins.includes('Scopes'))
  assert.match(serverInstructions(ALL).split('\n')[0], /^Purpose: /)
  assert.throws(() => serverInstructions({ ...ALL, order: ['purpose', 'nope'] }), TypeError)
  assert.equal(DEFAULT_ORDER[0], 'purpose')
})

test('homepage block escapes every config value and has a labelled section', () => {
  const html = forAgentsBlock({ ...ALL, purpose: HOSTILE, limits: HOSTILE, scopes: [{ name: "x<script>alert(1)</script>", what: HOSTILE }], firstCall: { tool: HOSTILE, why: HOSTILE }, refresh: HOSTILE, errors: [{ status: 403, meaning: HOSTILE, action: HOSTILE }], docsUrl: 'https://notes.example/docs?a=1&b=2' })
  assert.ok(!html.includes('<script>') && !html.includes('<img'))
  assert.ok(html.includes('href="https://notes.example/docs?a=1&amp;b=2"'))
  assert.match(html, /<section class="for-agents" aria-labelledby="for-agents-title">/)
  assert.match(html, /<h2 id="for-agents-title">For agents<\/h2>/)
})

test('llms.txt and instructions keep each config value on its own line', () => {
  const c = { ...FIXTURE, purpose: 'a\n## Injected\nb', errors: [{ status: 403, meaning: 'x\n## Injected', action: 'y' }] }
  assert.ok(!/^## Injected/m.test(llmsTxt(c)))
  assert.ok(!/^## Injected/m.test(serverInstructions(c)))
})

test('unsafe URLs and paths are refused', () => {
  for (const docsUrl of ['https://notes.example/docs\n## Injected', 'https://notes.example/a b', 'https://user:pw@notes.example/docs', 'https://notes.example/a)[x](https://evil.example/', 'javascript:alert(1)', 'data:text/html,x', 'http://notes.example/docs']) {
    if (docsUrl.includes(')[')) {
      // valid URL characters; the angle-bracket link keeps them inside the destination
      assert.ok(llmsTxt({ ...FIXTURE, docsUrl }).includes(`(<${docsUrl}>)`))
      continue
    }
    for (const f of SURFACES) assert.throws(() => f({ ...FIXTURE, docsUrl }), TypeError, `${f.name} ${docsUrl}`)
  }
  assert.throws(() => forAgentsBlock({ ...FIXTURE, origin: 'javascript:alert(1)//' }), TypeError)
  for (const mcpPath of ['https://other.example/mcp', '//other.example/mcp', 'mcp', '/mcp?x=1', '/mcp#t']) assert.throws(() => llmsTxt({ ...FIXTURE, mcpPath }), TypeError)
  for (const f of SURFACES) assert.throws(() => f({ ...FIXTURE, authorizationServer: 'data:x' }), TypeError)
  for (const bad of ['https://auth.example/?x=1', 'https://auth.example/#f']) assert.throws(() => authServerMetadataUrl(bad), TypeError)
})

test('protected-resource metadata: root and path forms, resource is the MCP URL', () => {
  assert.deepEqual(metadataPaths(FIXTURE), { root: '/.well-known/oauth-protected-resource', path: '/.well-known/oauth-protected-resource/mcp' })
  assert.equal(metadataPaths({ ...FIXTURE, mcpPath: '/mcp/' }).path, '/.well-known/oauth-protected-resource/mcp/')
  assert.deepEqual(metadataPaths({ ...FIXTURE, mcpPath: '/' }), { root: '/.well-known/oauth-protected-resource', path: null })
  const m = protectedResourceMetadata(ALL)
  assert.equal(m.resource, 'https://notes.example/mcp')
  assert.deepEqual(m.authorization_servers, ['https://notes.example'])
  assert.deepEqual(m.scopes_supported, ['notes:read', 'notes:write'])
  assert.equal(m.resource_documentation, 'https://notes.example/docs/agents')
})

test('authorization-server metadata URL follows RFC 8414 for issuers with a path', () => {
  assert.equal(authServerMetadataUrl('https://notes.example'), 'https://notes.example/.well-known/oauth-authorization-server')
  assert.equal(authServerMetadataUrl('https://auth.example/issuer'), 'https://auth.example/.well-known/oauth-authorization-server/issuer')
})

test('no token: 401 with the metadata pointer and no error code', () => {
  const r = unauthorized(FIXTURE)
  assert.equal(r.status, 401)
  assert.equal(r.headers['www-authenticate'], `Bearer resource_metadata="${META}"`)
  assert.equal(r.headers['cache-control'], 'no-store')
  const body = JSON.parse(r.body)
  assert.ok(!('error' in body))
  assert.equal(body.resource_metadata, META)
  assert.match(body.message, /Sign in first/)
})

test('bad presented token: invalid_token 401, keeping scope and the metadata pointer', () => {
  const r = unauthorized(FIXTURE, { error: 'invalid_token', scope: 'notes:read notes:write' })
  assert.equal(r.status, 401)
  assert.equal(r.headers['www-authenticate'], `Bearer error="invalid_token", scope="notes:read notes:write", resource_metadata="${META}"`)
  assert.equal(JSON.parse(r.body).error, 'invalid_token')
  assert.equal(unauthorized(FIXTURE, { error: 'insufficient_scope', scope: 'notes:write' }).status, 403)
  assert.equal(unauthorized(FIXTURE, { error: 'invalid_request' }).status, 400)
  assert.doesNotMatch(JSON.parse(unauthorized(FIXTURE, { error: 'invalid_request' }).body).message, /Sign in/)
  for (const error of ['toString', '__proto__', 'not_member']) assert.throws(() => unauthorized(FIXTURE, { error }), TypeError)
  for (const scope of ['a"b', 'a\\b', 'a\nb', '', ' a']) assert.throws(() => unauthorized(FIXTURE, { error: 'insufficient_scope', scope }), TypeError)
})

test('the unknown-query rule appears only when the app says it is tested; extra rules are the app\'s own', () => {
  for (const f of SURFACES) {
    assert.ok(!f({ ...FIXTURE, ignoresUnknownQuery: false }).includes('codemode=false'), f.name)
    assert.ok(f({ ...FIXTURE, ignoresUnknownQuery: false }).includes('never re-post'), f.name)
    assert.ok(f({ ...FIXTURE, extraRules: ['Claim an item before working on it.'] }).includes('Claim an item before working on it.'), f.name)
  }
  assert.throws(() => llmsTxt({ ...FIXTURE, extraRules: [''] }), TypeError)
  assert.throws(() => llmsTxt({ ...FIXTURE, extraRules: ['wait for Retry-After'] }), /only where the server sends it/)
  assert.match(forAgentsBlock(FIXTURE), /<h3>Rules and errors<\/h3>\n  <ul class="for-agents-rules">/)
})

test('lifetimes and error rows must be real text', () => {
  for (const bad of [{ name: '' }, { purpose: undefined }, { firstCall: { tool: 'whoami' } }, { scopes: [] }, { scopes: [{ name: 'a b', what: 'x' }] }, { scopes: [{ name: 'a', what: '' }] }, { limits: '' }, { accessTokenLifetime: '' }, { accessTokenLifetime: 3600 }, { refresh: '' }, { refresh: undefined }, { errors: [{ status: 403, meaning: 'x' }] }, { errors: [{ status: 403, meaning: ' ', action: 'y' }] }]) {
    assert.throws(() => llmsTxt({ ...FIXTURE, ...bad }), TypeError, JSON.stringify(bad))
  }
})
