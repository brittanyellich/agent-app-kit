// "For agents" pieces that all say the same thing, built from one config:
//   forAgentsBlock(c)        HTML block for the app's homepage
//   llmsTxt(c)               /llms.txt
//   serverInstructions(c)    the MCP `initialize` result's `instructions`
//   protectedResourceMetadata(c), metadataPaths(c), unauthorized(c, opts)
// Every value placed in HTML is escaped. Replace FIXTURE with your app's real values.

export const FIXTURE = {
  name: 'Example Notes',
  purpose: 'Keep shared notes for a person and their agents. Notes live in the person\'s own atproto repository.',
  origin: 'https://notes.example',
  mcpPath: '/mcp',
  authorizationServer: 'https://notes.example',
  // Dynamic Client Registration: { dcr: true, endpoint: <absolute URL> }, or
  // { dcr: false, how: '<how a client gets a client ID>' } when DCR isn't enabled.
  registration: { dcr: true, endpoint: 'https://notes.example/oauth/register' },
  scopes: [
    { name: 'notes:read', what: 'Read your notes' },
    { name: 'notes:write', what: 'Create and edit your notes' },
  ],
  // Placeholders: set your server's real policy. There is no universal lifetime.
  accessTokenLifetime: '{{ACCESS_TOKEN_LIFETIME}}',
  // How renewal works, in your words (rotation, idle or absolute deadline, whether use extends it).
  // null when the server issues no refresh token: no renewal copy is shown.
  refresh: '{{REFRESH_POLICY}}',
  errors: null, // null uses DEFAULT_ERRORS; set your own rows when a status means something else
  firstCall: { tool: 'whoami', why: 'confirms which account you are acting for and what you may do' },
  limits: null, // optional: say only limits the server actually enforces
  docsUrl: null, // optional page of agent docs
  // Rules: the re-read rule always applies. Set ignoresUnknownQuery: true only once your server is
  // tested to accept and ignore unknown query parameters; extraRules adds your own lines.
  ignoresUnknownQuery: false,
  extraRules: [],
  order: null, // optional order of the `initialize` instructions; null uses DEFAULT_ORDER
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ESC[ch])

// Links and advertised URLs must be https (or http on a loopback host for local testing).
export function safeUrl(u) {
  // The original string is returned, so refuse anything the parser would silently strip or encode.
  if (typeof u !== 'string' || /[\s\x00-\x1f\x7f<>"'`]/.test(u)) throw new TypeError('URL has whitespace, control or markup characters')
  const url = new URL(u)
  if (url.username || url.password || u.includes('@')) throw new TypeError('URL has credentials')
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) throw new TypeError(`not an https URL: ${url.protocol}`)
  return String(u) // validated, returned as written (an issuer must match exactly)
}

// RFC 8414 3.1: the well-known segment goes between the host and the issuer's path.
export function authServerMetadataUrl(issuer) {
  const u = new URL(safeUrl(issuer))
  if (u.search || u.hash || issuer.includes('#') || issuer.includes('?')) throw new TypeError('issuer has no query or fragment (RFC 8414 2)')
  return `${u.origin}/.well-known/oauth-authorization-server${u.pathname === '/' ? '' : u.pathname}`
}

// What each status means for agents. Per app: replace any row whose meaning differs in your app.
// The 429 row mentions `Retry-After` only when the server actually sends it (`retryAfter: true`).
export const DEFAULT_ERRORS = [
  { status: 401, meaning: 'not signed in, or the token is no longer valid', action: 'sign in or renew through OAuth; follow `resource_metadata` in the `WWW-Authenticate` header' },
  { status: 403, meaning: 'signed in but not allowed', action: 'asking again won\'t help' },
  { status: 409, meaning: 'the state changed since you last read it', action: 're-read, then decide again; never resend the same write blindly' },
  { status: 429, meaning: 'too many requests', action: 'slow down and try again later' },
]

export const RATE_LIMIT_WITH_RETRY_AFTER = { status: 429, meaning: 'too many requests', action: 'wait as long as the `Retry-After` header says before the next call', retryAfter: true }

// A worked example only, from one real app (TabHoard), showing app-specific rows and policy.
export const TABHOARD_EXAMPLE = {
  accessTokenLifetime: '15 minutes',
  refresh: 'rotating refresh tokens, 45 days absolute from sign-in; renewing never extends it',
  errors: [
    DEFAULT_ERRORS[0],
    { status: 403, meaning: 'a cross-origin browser request was refused', action: 'call from your MCP client or server, not a web page on another origin' },
    DEFAULT_ERRORS[3],
  ],
}

// Sections of the `initialize` instructions, in the default order.
export const DEFAULT_ORDER = ['purpose', 'firstCall', 'signin', 'scopes', 'lifetimes', 'limits', 'rules', 'errors', 'docs']

function checkErrors(rows) {
  for (const e of rows) {
    if (typeof e.meaning !== 'string' || !e.meaning.trim() || typeof e.action !== 'string' || !e.action.trim()) throw new TypeError('error row needs meaning and action text')
    if (!Number.isInteger(e.status) || e.status < 400 || e.status > 599) throw new TypeError('error row needs a 4xx or 5xx status')
    if (e.code !== undefined && !/^[a-z][a-z0-9_]*$/.test(e.code)) throw new TypeError('error code must be snake_case')
    if (/retry-after/i.test(`${e.meaning} ${e.action}`) && e.retryAfter !== true) throw new TypeError('mention Retry-After only where the server sends it (retryAfter: true)')
  }
}

// Refuses to render while a {{PLACEHOLDER}} is left or a URL or option is unsafe.
export function assertConfigured(c) {
  mcpUrl(c)
  authServerMetadataUrl(c.authorizationServer)
  if (c.docsUrl != null) safeUrl(c.docsUrl)
  const r = c.registration
  if (r?.dcr === true) safeUrl(r.endpoint)
  else if (!(r?.dcr === false && typeof r.how === 'string' && r.how)) throw new TypeError('registration must be { dcr: true, endpoint } or { dcr: false, how }')
  const text = (v) => typeof v === 'string' && v.trim() !== ''
  for (const k of ['name', 'purpose']) if (!text(c[k])) throw new TypeError(`${k} must be text`)
  if (!text(c.firstCall?.tool) || !text(c.firstCall?.why)) throw new TypeError('firstCall needs tool and why')
  if (!Array.isArray(c.scopes) || !c.scopes.length || c.scopes.some((s) => !/^[\x21\x23-\x5B\x5D-\x7E]+$/.test(s?.name ?? '') || !text(s.what))) throw new TypeError('scopes need a scope-token name and what')
  if (c.limits != null && !text(c.limits)) throw new TypeError('limits must be text or null')
  if (c.registration?.dcr === false && !text(c.registration.how)) throw new TypeError('registration.how must be text')
  if (!text(c.accessTokenLifetime)) throw new TypeError('accessTokenLifetime must be text')
  if (c.refresh !== null && !text(c.refresh)) throw new TypeError('refresh must be text, or null when no refresh token is issued')
  checkErrors(c.errors ?? DEFAULT_ERRORS)
  if (c.extraRules != null && (!Array.isArray(c.extraRules) || c.extraRules.some((r) => typeof r !== 'string' || !r))) throw new TypeError('extraRules must be non-empty strings')
  checkErrors((c.extraRules ?? []).map((r) => ({ status: 400, meaning: r, action: 'x' })))
  if (c.order != null && (!Array.isArray(c.order) || c.order.some((k) => !DEFAULT_ORDER.includes(k)))) throw new TypeError(`order uses only: ${DEFAULT_ORDER.join(', ')}`)
  const left = JSON.stringify(c).match(/\{\{[A-Z_]+\}\}/g)
  if (left) throw new TypeError(`unset placeholders: ${[...new Set(left)].join(', ')}`)
  return c
}

export function mcpUrl(c) {
  if (typeof c.mcpPath !== 'string' || !c.mcpPath.startsWith('/') || c.mcpPath.startsWith('//') || /[?#]/.test(c.mcpPath)) throw new TypeError('mcpPath must be a path on origin')
  const url = new URL(c.mcpPath, c.origin)
  if (url.origin !== new URL(c.origin).origin) throw new TypeError('mcpPath must stay on origin')
  return safeUrl(url.href)
}

// RFC 9728: root metadata, plus the path-suffixed form for a resource with a path. Serve both;
// clients differ in which one they try first.
export function metadataPaths(c) {
  const path = new URL(mcpUrl(c)).pathname // kept exactly, including a trailing slash (RFC 9728 3.1)
  return {
    root: '/.well-known/oauth-protected-resource',
    path: path && path !== '/' ? `/.well-known/oauth-protected-resource${path}` : null,
  }
}

const metadataUrl = (c) => new URL(metadataPaths(c).path ?? metadataPaths(c).root, c.origin).href

export function protectedResourceMetadata(c) {
  assertConfigured(c)
  return {
    resource: mcpUrl(c),
    authorization_servers: [safeUrl(c.authorizationServer)],
    scopes_supported: c.scopes.map((s) => s.name),
    bearer_methods_supported: ['header'],
    ...(c.docsUrl ? { resource_documentation: safeUrl(c.docsUrl) } : {}),
  }
}

// RFC 6750 3.1 status for each bearer error code.
const BEARER_STATUS = { invalid_request: 400, invalid_token: 401, insufficient_scope: 403 }

const MESSAGES = {
  missing: (m) => `Sign in first. OAuth details are in the protected-resource metadata at ${m}.`,
  invalid_request: (m) => `The request was malformed; fix it rather than signing in again. Details: ${m}.`,
  invalid_token: (m) => `The token was not accepted; renew it or sign in again. OAuth details: ${m}.`,
  insufficient_scope: (m) => `Signed in, but this needs more access than was granted. Scopes are listed in the protected-resource metadata at ${m}.`,
}

// The challenge for a request the MCP refuses on auth grounds. RFC 6750 3.1:
//   no token presented   -> omit `error` (default): 401, `Bearer resource_metadata="…"`
//   a presented token is bad -> error: 'invalid_token' (401); 'insufficient_scope' (403); 'invalid_request' (400)
// `scope` (optional) keeps a scope hint in the challenge alongside `resource_metadata`.
// The header is what clients follow; the body helps a model or person reading the raw reply.
// Neither echoes the request. App-native refusals (not OAuth) are your own error rows, not this.
export function unauthorized(c, { error, scope } = {}) {
  assertConfigured(c)
  if (error !== undefined && !Object.hasOwn(BEARER_STATUS, error)) throw new TypeError('unknown bearer error code')
  if (scope !== undefined && !/^[\x21\x23-\x5B\x5D-\x7E]+( [\x21\x23-\x5B\x5D-\x7E]+)*$/.test(scope)) throw new TypeError('scope must be space-separated scope tokens')
  const metadata = metadataUrl(c)
  const params = [error && `error="${error}"`, scope && `scope="${scope}"`, `resource_metadata="${metadata}"`].filter(Boolean)
  return {
    status: error ? BEARER_STATUS[error] : 401,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'www-authenticate': `Bearer ${params.join(', ')}` },
    body: JSON.stringify({ ...(error ? { error } : {}), message: MESSAGES[error ?? 'missing'](metadata), resource_metadata: metadata }),
  }
}

export const REREAD_RULE = 'Re-read state before acting again. After a timeout or an unclear error, read first; never re-post a write, because it may already have happened.'
export const UNKNOWN_QUERY_RULE = 'Unknown query parameters on the MCP URL are ignored (for example a client-added `?codemode=false`), so they never change behavior or cause an error.'

const rules = (c) => [REREAD_RULE, ...(c.ignoresUnknownQuery === true ? [UNKNOWN_QUERY_RULE] : []), ...(c.extraRules ?? [])]

const errorRows = (c) => (c.errors ?? DEFAULT_ERRORS).map((e) => `${e.status}${e.code ? ` \`${e.code}\`` : ''}: ${e.meaning}. ${e.action[0].toUpperCase()}${e.action.slice(1)}.`)

// One model, three renderings. Each section is { label, text } or a list of lines; absent options
// leave their section out.
function sections(c) {
  const p = metadataPaths(c)
  const metaRoot = new URL(p.root, c.origin).href
  const metaPath = p.path ? new URL(p.path, c.origin).href : null
  const r = c.registration
  return {
    purpose: { label: 'Purpose', text: c.purpose },
    mcp: { label: 'MCP server', text: `\`${mcpUrl(c)}\` (Streamable HTTP)` },
    signin: {
      label: 'Sign-in',
      text: [
        `OAuth 2.1 with PKCE (S256). Authorization server \`${safeUrl(c.authorizationServer)}\`, metadata \`${authServerMetadataUrl(c.authorizationServer)}\`.`,
        r.dcr
          ? `Register your client with Dynamic Client Registration at \`${safeUrl(r.endpoint)}\`. If a stored client ID is refused (\`invalid_client\`), register again, then sign in again.`
          : `Client registration: ${r.how}`,
        `Protected-resource metadata: \`${metaRoot}\`${metaPath ? ` and \`${metaPath}\`` : ''}.`,
      ].join(' '),
    },
    scopes: { label: 'Scopes', text: `${c.scopes.map((s) => `\`${s.name}\` (${s.what})`).join(', ')}. Ask only for what the task needs.` },
    lifetimes: {
      label: 'Lifetimes',
      text: c.refresh == null
        ? `Access tokens last ${c.accessTokenLifetime}. No refresh token is issued; sign in again when it expires.`
        : `Access tokens last ${c.accessTokenLifetime}. Renewal: ${c.refresh}.`,
    },
    firstCall: { label: 'First call', text: `\`${c.firstCall.tool}\`: it ${c.firstCall.why}.` },
    limits: c.limits ? { label: 'Limits', text: `${c.limits}.` } : null,
    rules: { label: 'Rules', lines: rules(c) },
    errors: { label: 'Errors', lines: errorRows(c) },
    docs: c.docsUrl ? { label: 'Docs', text: `\`${safeUrl(c.docsUrl)}\`` } : null,
  }
}

const oneLine = (s) => String(s).replace(/[\r\n]+/g, ' ')

export function serverInstructions(c) {
  assertConfigured(c)
  const s = sections(c)
  return (c.order ?? DEFAULT_ORDER)
    .map((k) => s[k])
    .filter(Boolean)
    .map((x) => (x.lines ? x.lines.map(oneLine).join('\n') : `${x.label}: ${oneLine(x.text)}`))
    .join('\n')
}

export function llmsTxt(c) {
  assertConfigured(c)
  const s = sections(c)
  const facts = ['mcp', 'signin', 'scopes', 'lifetimes', 'firstCall', 'limits'].map((k) => s[k]).filter(Boolean)
  return `# ${oneLine(c.name)}

> ${oneLine(c.purpose)}

## For agents

${facts.map((x) => `- ${x.label}: ${oneLine(x.text)}`).join('\n')}

## Rules

${[...s.rules.lines, ...s.errors.lines].map((r) => `- ${oneLine(r)}`).join('\n')}
${c.docsUrl ? `\n## More\n\n- [Agent docs](<${safeUrl(c.docsUrl)}>)\n` : ''}`
}

export function forAgentsBlock(c) {
  assertConfigured(c)
  const s = sections(c)
  const html = (t) => esc(t).replace(/`([^`]+)`/g, '<code>$1</code>')
  const facts = ['mcp', 'signin', 'scopes', 'lifetimes', 'firstCall', 'limits'].map((k) => s[k]).filter(Boolean)
  return `<section class="for-agents" aria-labelledby="for-agents-title">
  <h2 id="for-agents-title">For agents</h2>
  <p>${esc(c.purpose)}</p>
  <dl>
${facts.map((x) => `    <dt>${esc(x.label)}</dt><dd>${html(x.text)}</dd>`).join('\n')}
  </dl>
  <h3>Rules and errors</h3>
  <ul class="for-agents-rules">${[...s.rules.lines, ...s.errors.lines].map((r) => `<li>${html(r)}</li>`).join('')}</ul>
  <p>Machine-readable: <a href="/llms.txt">/llms.txt</a>${c.docsUrl ? ` · <a href="${esc(safeUrl(c.docsUrl))}">Agent docs</a>` : ''}</p>
</section>`
}
