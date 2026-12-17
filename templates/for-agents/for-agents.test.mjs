// node --test templates/for-agents/   (Node 22+, no dependencies)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIXTURE, forAgentsBlock, llmsTxt, metadataPaths, protectedResourceMetadata, serverInstructions, unauthorized } from './render.mjs'

const HOSTILE = '"><script>alert(1)</script><img src=x onerror=alert(1)>'

test('every surface states the same MCP URL, first call and rules', () => {
  const html = forAgentsBlock(FIXTURE)
  const txt = llmsTxt(FIXTURE)
  const ins = serverInstructions(FIXTURE)
  for (const s of [html, txt]) {
    assert.ok(s.includes('https://notes.example/mcp'))
    assert.ok(s.includes('https://notes.example/.well-known/oauth-protected-resource'))
    assert.ok(s.includes('https://notes.example/.well-known/oauth-protected-resource/mcp'))
    assert.ok(s.includes('notes:read') && s.includes('notes:write'))
    assert.ok(s.includes('1 hour') && s.includes('30 days'))
  }
  assert.ok(ins.includes('notes:read') && ins.includes('1 hour') && ins.includes('/.well-known/oauth-protected-resource/mcp'))
  for (const s of [html, txt, ins]) {
    assert.ok(s.includes('whoami'))
    assert.match(s, /never re-post/)
    assert.match(s, /codemode=false/)
    assert.match(s, /Retry-After/)
  }
})

test('llms.txt has the expected sections', () => {
  const txt = llmsTxt(FIXTURE)
  assert.match(txt, /^# Example Notes\n\n> /)
  for (const h of ['## For agents', '## Rules', '## More']) assert.ok(txt.includes(h), h)
  assert.match(txt, /Dynamic Client Registration/)
  assert.match(txt, /PKCE \(S256\)/)
})

test('homepage block escapes every config value and has a labelled section', () => {
  const html = forAgentsBlock({ ...FIXTURE, purpose: HOSTILE, limits: HOSTILE, scopes: [{ name: HOSTILE, what: HOSTILE }], firstCall: { tool: HOSTILE, why: HOSTILE }, docsUrl: 'https://notes.example/a?b="><script>' })
  assert.ok(!html.includes('<script>') && !html.includes('<img'))
  assert.match(html, /<section class="for-agents" aria-labelledby="for-agents-title">/)
  assert.match(html, /<h2 id="for-agents-title">For agents<\/h2>/)
})

test('non-https links and unknown bearer error codes are refused', () => {
  for (const docsUrl of ['javascript:alert(1)', 'data:text/html,x', 'http://notes.example/docs']) {
    assert.throws(() => forAgentsBlock({ ...FIXTURE, docsUrl }), TypeError)
    assert.throws(() => llmsTxt({ ...FIXTURE, docsUrl }), TypeError)
  }
  assert.throws(() => forAgentsBlock({ ...FIXTURE, origin: 'javascript:alert(1)//' }), TypeError)
  assert.throws(() => protectedResourceMetadata({ ...FIXTURE, authorizationServer: 'javascript:x' }), TypeError)
  assert.throws(() => protectedResourceMetadata({ ...FIXTURE, docsUrl: 'data:x' }), TypeError)
  assert.throws(() => unauthorized(FIXTURE, { error: 'x", scope="admin' }), TypeError)
  const scope = unauthorized(FIXTURE, { error: 'insufficient_scope' })
  assert.equal(scope.status, 403)
  assert.match(scope.headers['www-authenticate'], /error="insufficient_scope"/)
})

test('llms.txt keeps each config value on its own line', () => {
  const txt = llmsTxt({ ...FIXTURE, purpose: 'a\n## Injected\nb' })
  assert.ok(!/^## Injected/m.test(txt))
})

test('protected-resource metadata: root and path forms, resource is the MCP URL', () => {
  assert.deepEqual(metadataPaths(FIXTURE), { root: '/.well-known/oauth-protected-resource', path: '/.well-known/oauth-protected-resource/mcp' })
  assert.equal(metadataPaths({ ...FIXTURE, mcpPath: '/mcp/' }).path, '/.well-known/oauth-protected-resource/mcp/')
  assert.deepEqual(metadataPaths({ ...FIXTURE, mcpPath: '/' }), { root: '/.well-known/oauth-protected-resource', path: null })
  const m = protectedResourceMetadata(FIXTURE)
  assert.equal(m.resource, 'https://notes.example/mcp')
  assert.deepEqual(m.authorization_servers, ['https://notes.example'])
  assert.deepEqual(m.scopes_supported, ['notes:read', 'notes:write'])
})

test('401 points to the metadata in the header and the body, and is not cached', () => {
  const r = unauthorized(FIXTURE)
  assert.equal(r.status, 401)
  assert.equal(r.headers['www-authenticate'], 'Bearer error="invalid_token", resource_metadata="https://notes.example/.well-known/oauth-protected-resource/mcp"')
  assert.equal(r.headers['cache-control'], 'no-store')
  const body = JSON.parse(r.body)
  assert.equal(body.resource_metadata, 'https://notes.example/.well-known/oauth-protected-resource/mcp')
  assert.match(body.message, /Sign in/)
})
