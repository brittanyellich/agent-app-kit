// MOCK PREVIEW ONLY. A tiny in-memory issuer that shows how the template plugs into an OAuth
// server: interaction state, CSRF, issuer binding and the Allow/Cancel decision. It does not
// sign anyone in, talk to a PDS, issue real tokens or refresh anything. Your real OAuth server
// owns client registration, redirect validation, PKCE, codes and tokens (guides/mcp.md).
//
//   node templates/consent/mock-issuer.mjs   then open http://127.0.0.1:8787/preview
import http from 'node:http'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { HEADERS, esc, headers, renderConsent, renderHandleEntry } from './render.mjs'

const sha = (s) => createHash('sha256').update(s).digest('hex')
// Compares byte lengths, not string lengths: timingSafeEqual throws on unequal buffers.
const same = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const ab = Buffer.from(a)
  const bb = Buffer.from(b)
  return ab.length === bb.length && timingSafeEqual(ab, bb)
}

export const FIXTURE = {
  brand: { name: 'Example Notes', mark: 'N' },
  client: { id: 'client-1', name: 'Sample Agent Client', redirectUris: ['https://client.example/callback'] },
  account: { handle: 'agent.example.com', did: 'did:example:agent' },
  // Example scopes only: describe your real scopes in plain language.
  permissions: ['Read the notes you share with it', 'Create notes in spaces you choose'],
  // Example policy only: show what your server actually enforces, or nothing.
  // Idle time counts from the last renewal, and revoking depends on what the client offers.
  lifetime: 'Access ends after 30 days without renewal, and after 90 days at most.',
  revoke: 'To stop it sooner, disconnect in the app if it offers that, or in Settings → Connected apps here.',
}

// `issuer` is this server's origin. An interaction belongs to one issuer, one browser (cookie
// hash) and one validated authorization request, and each step is allowed only once.
export function createMockIssuer({ issuer, fixture = FIXTURE } = {}) {
  if (typeof issuer !== 'string' || new URL(issuer).origin !== issuer) throw new Error('issuer must be an origin')
  const interactions = new Map()
  const grants = []

  // Called only after your OAuth server validated client_id, redirect_uri (exact registered
  // match), PKCE, scope and state. The mock skips that validation and takes the fixture.
  function startInteraction({ redirectUri = fixture.client.redirectUris[0], state = 'xyz' } = {}) {
    if (!fixture.client.redirectUris.includes(redirectUri)) throw new Error('redirect_uri not registered')
    const id = randomBytes(16).toString('base64url')
    const browser = randomBytes(32).toString('base64url')
    const csrf = randomBytes(32).toString('base64url')
    interactions.set(id, { issuer, browser: sha(browser), csrf, clientId: fixture.client.id, redirectUri, state })
    return { id, browser, csrf }
  }

  function back(it, params) {
    const u = new URL(it.redirectUri)
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
    u.searchParams.set('state', it.state)
    u.searchParams.set('iss', it.issuer)
    return { status: 303, headers: { location: u.href, 'cache-control': 'no-store' } }
  }

  // POST /consent/decide. Every check fails closed with a page, never a redirect, because an
  // unverified request must not be able to send the browser anywhere.
  function decide({ cookie, form }) {
    const id = form.get('interaction') ?? ''
    const it = interactions.get(id)
    if (!it || it.issuer !== issuer) return { status: 400, body: 'This request expired. Start again from the app.' }
    if (!cookie || sha(cookie) !== it.browser) return { status: 403, body: 'This request was opened in another browser.' }
    if (!same(form.get('csrf'), it.csrf)) return { status: 403, body: 'This request could not be verified.' }
    interactions.delete(id)
    const client = fixture.client.id === it.clientId ? fixture.client : null
    if (!client || !client.redirectUris.includes(it.redirectUri)) return { status: 400, body: 'The app registration changed. Start again from the app.' }
    // Cancel: no grant, no code. OAuth access_denied to the validated, registered redirect URI.
    if (form.get('decision') !== 'allow') return back(it, { error: 'access_denied' })
    const code = randomBytes(16).toString('base64url')
    grants.push({ clientId: it.clientId, account: fixture.account.did, code: sha(code) })
    return back(it, { code })
  }

  return { startInteraction, decide, grants, interactions }
}

const cookieOf = (req) => (req.headers.cookie ?? '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === 'mock_interaction')?.[1]

export function createPreviewServer() {
  const css = readFileSync(new URL('./consent.css', import.meta.url))
  // The issuer is the address actually bound, so `iss` is right even when port 0 picks one.
  let issuer, mock
  const server = http.createServer((req, res) => {
    if (!mock) {
      issuer = `http://127.0.0.1:${server.address().port}`
      mock = createMockIssuer({ issuer })
    }
    const url = new URL(req.url, issuer)
    if (url.pathname === '/consent.css') return res.writeHead(200, { 'content-type': 'text/css' }).end(css)
    if (req.method === 'GET' && url.pathname === '/preview/handle') {
      return res.writeHead(200, headers('https:')).end(renderHandleEntry({ brand: FIXTURE.brand, interaction: 'preview', csrf: 'preview', error: url.searchParams.get('error') ?? '' }))
    }
    if (req.method === 'GET' && url.pathname === '/preview') {
      const it = mock.startInteraction()
      return res.writeHead(200, { ...headers(new URL(FIXTURE.client.redirectUris[0]).origin), // The preview runs on plain http. A real issuer uses `__Host-` with Secure.
        'set-cookie': `mock_interaction=${it.browser}; Path=/; HttpOnly; SameSite=Lax` })
        .end(renderConsent({ ...FIXTURE, redirectHost: new URL(FIXTURE.client.redirectUris[0]).host, client: FIXTURE.client, interaction: it.id, csrf: it.csrf }))
    }
    if (req.method === 'POST' && url.pathname === '/consent/decide') {
      let body = ''
      req.on('data', (c) => { body += c; if (body.length > 4096) req.destroy() })
      req.on('end', () => {
        const out = mock.decide({ cookie: cookieOf(req), form: new URLSearchParams(body) })
        res.writeHead(out.status, out.headers ?? HEADERS).end(out.body ? `<!doctype html><title>Stopped</title><p>${esc(out.body)}</p>` : '')
      })
      return
    }
    res.writeHead(404).end()
  })
  return server
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createPreviewServer().listen(8787, '127.0.0.1', () => console.log('Mock preview: http://127.0.0.1:8787/preview and /preview/handle'))
}
