// node --test templates/consent/   (Node 22+, no dependencies)
// Static checks stand in for a browser: no JS, keyboard order, focus styles, mobile layout,
// escaping. The decision tests run the mock issuer over real HTTP.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { HEADERS, headers, displayName, esc, renderConsent, renderHandleEntry } from './render.mjs'
import { FIXTURE, createMockIssuer, createPreviewServer } from './mock-issuer.mjs'

const css = readFileSync(new URL('./consent.css', import.meta.url), 'utf8')
const view = (over = {}) => renderConsent({ ...FIXTURE, redirectHost: 'client.example', interaction: 'i1', csrf: 'c1', ...over })
const HOSTILE = '"><script>alert(1)</script><img src=x onerror=alert(1)>\u202egnp.exe `x` \'y\''

test('no JavaScript: no script, inline handlers or javascript: URLs, and CSP forbids scripts', () => {
  for (const html of [view({ client: { name: HOSTILE } }), renderHandleEntry({ brand: FIXTURE.brand, interaction: 'i', csrf: 'c', handle: HOSTILE, error: HOSTILE })]) {
    assert.doesNotMatch(html, /<script/i)
    assert.doesNotMatch(html.replace(/"[^"]*"/g, "\"\""), /<[a-z][^>]*\son[a-z]+\s*=/i, "no handler attribute on a real tag")
    assert.doesNotMatch(html, /javascript:/i)
  }
  assert.match(HEADERS['content-security-policy'], /default-src 'none'/)
  assert.doesNotMatch(HEADERS['content-security-policy'], /script-src/)
  assert.match(HEADERS['content-security-policy'], /form-action 'self'/)
  assert.match(HEADERS['content-security-policy'], /frame-ancestors 'none'/)
  // The post-decision redirect must be allowed by form-action, or Chromium blocks it.
  assert.match(headers('https://client.example')['content-security-policy'], /form-action 'self' https:\/\/client\.example;/)
  assert.match(headers('https:')['content-security-policy'], /form-action 'self' https:;/)
  assert.throws(() => headers('https://a.example; script-src *'))
  assert.throws(() => headers('javascript:alert(1)'))
})

test('account shows the handle only, never a DID fallback', () => {
  assert.doesNotMatch(view({ account: { did: 'did:example:agent' } }), /did:example|Signed in as/)
  assert.match(view(), /Signed in as <strong>@agent\.example\.com/)
})

test('hostile client names are escaped, stripped of bidi controls, truncated and labelled unverified', () => {
  const html = view({ client: { name: HOSTILE } })
  assert.ok(!html.includes('<img'))
  assert.ok(!html.includes('\u202e'))
  assert.match(html, /&#34;&#62;&#60;script&#62;/)
  assert.match(html, /<span class="badge">Unverified app<\/span>/)
  assert.match(html, /chose this name itself/)
  assert.equal(displayName('a'.repeat(200)).length, 60)
  assert.ok(displayName('a'.repeat(58) + '😀😀😀').isWellFormed(), 'no split surrogate pair')
  assert.equal(Array.from(displayName('😀'.repeat(100))).length, 60)
  assert.equal(displayName('  \u200b '), 'An unnamed app')
  assert.equal(esc('<&>"\'`'), '&#60;&#38;&#62;&#34;&#39;&#96;')
})

test('redirect host appears before the permissions, one line each; lifetime and revoke only when given', () => {
  const html = view()
  assert.ok(html.indexOf('client.example') < html.indexOf('class="permissions"'))
  assert.equal((html.match(/<li>/g) ?? []).length, FIXTURE.permissions.length)
  assert.match(html, /class="note">Access ends after 30 days without renewal/)
  const bare = view({ lifetime: null, revoke: null })
  assert.doesNotMatch(bare, /class="note"/)
  assert.doesNotMatch(bare, /refresh|forever|never expires/i)
})

test('keyboard: native controls in a sensible order, no positive tabindex, visible focus, skip link', () => {
  const html = view()
  assert.doesNotMatch(html, /tabindex="[1-9]/)
  const form = html.slice(html.indexOf('<form'))
  assert.match(form, /method="post"/)
  assert.ok(form.indexOf('value="deny"') < form.indexOf('value="allow"'), 'Cancel first, so Enter in the form never allows')
  assert.match(form, /type="submit" name="decision" value="deny"[^>]*>Cancel</)
  assert.match(form, /type="submit" name="decision" value="allow"[^>]*>Allow</)
  assert.match(css, /:focus-visible\s*{\s*outline: 3px solid/)
  assert.doesNotMatch(css, /outline:\s*(none|0)/)
  assert.match(html, /<a class="skip" href="#main">/)
  assert.match(css, /\.skip:focus/)
})

test('screen readers: lang, landmarks, labelled card and inputs, errors announced', () => {
  const html = view()
  assert.match(html, /<html lang="en">/)
  assert.match(html, /<main id="main"/)
  assert.match(html, /<section class="card" aria-labelledby="title">/)
  assert.match(html, /<h1 id="title">/)
  const entry = renderHandleEntry({ brand: FIXTURE.brand, interaction: 'i', csrf: 'c', error: 'Handle not found' })
  assert.match(entry, /<label for="handle">/)
  assert.match(entry, /aria-describedby="handle-error" aria-invalid="true"/)
  assert.match(entry, /role="alert">Handle not found/)
  assert.match(entry, /autocomplete="username"/)
})

test('mobile: viewport meta, fluid card, stacked full-width 44px buttons under 30rem', () => {
  assert.match(view(), /name="viewport" content="width=device-width, initial-scale=1"/)
  assert.match(css, /max-width: 28rem/)
  assert.match(css, /min-height: 44px/)
  const small = css.slice(css.indexOf('@media (max-width: 30rem)'))
  assert.match(small, /\.actions { flex-direction: column; }/)
  assert.match(small, /\.actions button { width: 100%; }/)
  assert.doesNotMatch(css, /width:\s*\d{3,}px/)
})

test('handle entry is the issuer\'s own screen and does not imitate the PDS', () => {
  const html = renderHandleEntry({ brand: FIXTURE.brand, interaction: 'i', csrf: 'c' })
  assert.match(html, /sign in on your own account's server/)
  assert.doesNotMatch(html, /type="password"/)
})

const ISSUER = 'https://issuer.example'
const form = (o) => new URLSearchParams(o)

test('Cancel writes no grant and returns access_denied to the registered redirect URI', () => {
  const mock = createMockIssuer({ issuer: ISSUER })
  const it = mock.startInteraction()
  const out = mock.decide({ cookie: it.browser, form: form({ interaction: it.id, csrf: it.csrf, decision: 'deny' }) })
  assert.equal(out.status, 303)
  const loc = new URL(out.headers.location)
  assert.equal(loc.origin + loc.pathname, FIXTURE.client.redirectUris[0])
  assert.equal(loc.searchParams.get('error'), 'access_denied')
  assert.equal(loc.searchParams.get('code'), null)
  assert.equal(loc.searchParams.get('iss'), ISSUER)
  assert.equal(mock.grants.length, 0)
  assert.equal(mock.decide({ cookie: it.browser, form: form({ interaction: it.id, csrf: it.csrf, decision: 'allow' }) }).status, 400, 'single use')
  assert.equal(mock.grants.length, 0)
})

test('a missing decision counts as Cancel', () => {
  const mock = createMockIssuer({ issuer: ISSUER })
  const it = mock.startInteraction()
  assert.equal(new URL(mock.decide({ cookie: it.browser, form: form({ interaction: it.id, csrf: it.csrf }) }).headers.location).searchParams.get('error'), 'access_denied')
  assert.equal(mock.grants.length, 0)
})

test('wrong CSRF, browser or issuer fails closed with no redirect and no grant', () => {
  const a = createMockIssuer({ issuer: ISSUER })
  const it = a.startInteraction()
  for (const [cookie, f] of [
    [it.browser, form({ interaction: it.id, csrf: 'nope', decision: 'allow' })],
    [it.browser, form({ interaction: it.id, decision: 'allow' })],
    [it.browser, form({ interaction: it.id, csrf: 'é'.repeat(it.csrf.length), decision: 'allow' })],
    ['other', form({ interaction: it.id, csrf: it.csrf, decision: 'allow' })],
    [undefined, form({ interaction: it.id, csrf: it.csrf, decision: 'allow' })],
    [it.browser, form({ interaction: 'unknown', csrf: it.csrf, decision: 'allow' })],
  ]) {
    const out = a.decide({ cookie, form: f })
    assert.ok(out.status >= 400 && !out.headers?.location)
  }
  assert.equal(a.grants.length, 0)
  assert.throws(() => a.startInteraction({ redirectUri: 'https://evil.example/cb' }), /not registered/)
  assert.throws(() => createMockIssuer(), /origin/)
  assert.throws(() => createMockIssuer({ issuer: 'https://issuer.example/path' }), /origin/)
  // An interaction from one issuer is unknown to another.
  const b = createMockIssuer({ issuer: 'https://other.example' })
  assert.equal(b.decide({ cookie: it.browser, form: form({ interaction: it.id, csrf: it.csrf, decision: 'allow' }) }).status, 400)
})

test('Allow writes exactly one grant and returns a code with state and iss', () => {
  const mock = createMockIssuer({ issuer: ISSUER })
  const it = mock.startInteraction({ state: 's1' })
  const loc = new URL(mock.decide({ cookie: it.browser, form: form({ interaction: it.id, csrf: it.csrf, decision: 'allow' }) }).headers.location)
  assert.ok(loc.searchParams.get('code'))
  assert.equal(loc.searchParams.get('state'), 's1')
  assert.equal(mock.grants.length, 1)
})

test('no-JS end to end: GET the page, submit the native Cancel form over HTTP', async () => {
  const server = createPreviewServer()
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const page = await fetch(base + '/preview')
    const html = await page.text()
    const cookie = page.headers.get('set-cookie').split(';')[0]
    const fields = Object.fromEntries([...html.matchAll(/type="hidden" name="([^"]+)" value="([^"]+)"/g)].map((m) => [m[1], m[2]]))
    const res = await fetch(base + '/consent/decide', { method: 'POST', redirect: 'manual', headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: form({ ...fields, decision: 'deny' }).toString() })
    assert.equal(res.status, 303)
    assert.equal(new URL(res.headers.get('location')).searchParams.get('error'), 'access_denied')
    assert.equal(new URL(res.headers.get('location')).searchParams.get('iss'), base)
    assert.equal((await fetch(base + '/consent.css')).headers.get('content-type'), 'text/css')
  } finally {
    server.close()
  }
})
