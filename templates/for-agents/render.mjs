// "For agents" pieces that all say the same thing, built from one config:
//   forAgentsBlock(c)        HTML block for the app's homepage
//   llmsTxt(c)               /llms.txt
//   serverInstructions(c)    the MCP `initialize` result's `instructions`
//   protectedResourceMetadata(c), metadataPaths(c), unauthorized(c)
// Every value placed in HTML is escaped. Replace FIXTURE with your app's real values.

export const FIXTURE = {
  name: 'Example Notes',
  purpose: 'Keep shared notes for a person and their agents. Notes live in the person\'s own atproto repository.',
  origin: 'https://notes.example',
  mcpPath: '/mcp',
  authorizationServer: 'https://notes.example',
  scopes: [
    { name: 'notes:read', what: 'Read your notes' },
    { name: 'notes:write', what: 'Create and edit your notes' },
  ],
  // Placeholders: set your server's real policy. There is no universal lifetime.
  accessTokenLifetime: '{{ACCESS_TOKEN_LIFETIME}}',
  refreshLifetime: '{{REFRESH_POLICY}}',
  errors: null, // null uses DEFAULT_ERRORS; set your own rows when a status means something else
  firstCall: { tool: 'whoami', why: 'confirms which account you are acting for and what you may do' },
  limits: '60 tool calls a minute per connection; replies over 1 MiB are refused',
  docsUrl: 'https://notes.example/docs/agents',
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

// RFC 6750 3.1 status for each bearer error code.
const BEARER_STATUS = { invalid_request: 400, invalid_token: 401, insufficient_scope: 403 }

const MESSAGES = {
  invalid_request: (m) => `The request was malformed; fix it rather than signing in again. Details: ${m}.`,
  invalid_token: (m) => `Sign in first. OAuth details are in the protected-resource metadata at ${m}.`,
  insufficient_scope: (m) => `Signed in, but this needs more access than was granted. Scopes are listed in the protected-resource metadata at ${m}.`,
}

// RFC 8414 3.1: the well-known segment goes between the host and the issuer's path.
export function authServerMetadataUrl(issuer) {
  const u = new URL(safeUrl(issuer))
  if (u.search || u.hash || issuer.includes('#') || issuer.includes('?')) throw new TypeError('issuer has no query or fragment (RFC 8414 2)')
  return `${u.origin}/.well-known/oauth-authorization-server${u.pathname === '/' ? '' : u.pathname}`
}

// What each status means for agents. Per app: a 403 isn't always "signed in but not allowed".
export const DEFAULT_ERRORS = [
  { status: 401, meaning: 'not signed in, or the token expired', action: 'sign in or renew through OAuth; follow `resource_metadata` in the `WWW-Authenticate` header' },
  { status: 403, meaning: 'signed in but not allowed', action: 'asking again won\'t help' },
  { status: 429, meaning: 'too many requests', action: 'wait for `Retry-After` before the next call' },
]

// A worked example only, from one real app (TabHoard), showing app-specific rows and policy.
export const TABHOARD_EXAMPLE = {
  accessTokenLifetime: '15 minutes',
  refreshLifetime: 'rotating refresh tokens, 45 days absolute from sign-in; renewing never extends it',
  errors: [
    DEFAULT_ERRORS[0],
    { status: 403, meaning: 'a cross-origin browser request was refused', action: 'call from your MCP client or server, not a web page on another origin' },
    DEFAULT_ERRORS[2],
  ],
}

// Refuses to render while a {{PLACEHOLDER}} is left in the config.
export function assertConfigured(c) {
  mcpUrl(c)
  authServerMetadataUrl(c.authorizationServer)
  safeUrl(c.docsUrl)
  const left = JSON.stringify(c).match(/\{\{[A-Z_]+\}\}/g)
  if (left) throw new TypeError(`unset placeholders: ${[...new Set(left)].join(', ')}`)
  return c
}

const errorRows = (c) => (c.errors ?? DEFAULT_ERRORS).map((e) => `${e.status}: ${e.meaning}. ${e.action[0].toUpperCase()}${e.action.slice(1)}.`)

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

export function protectedResourceMetadata(c) {
  assertConfigured(c)
  return {
    resource: mcpUrl(c),
    authorization_servers: [safeUrl(c.authorizationServer)],
    scopes_supported: c.scopes.map((s) => s.name),
    bearer_methods_supported: ['header'],
    resource_documentation: safeUrl(c.docsUrl),
  }
}

// 401 for a request without a valid token. The header is what clients follow; the body helps a
// model or person reading the raw reply. Neither echoes the request.
export function unauthorized(c, { error = 'invalid_token' } = {}) {
  assertConfigured(c)
  if (!Object.hasOwn(BEARER_STATUS, error)) throw new TypeError('unknown bearer error code')
  const metadata = new URL(metadataPaths(c).path ?? metadataPaths(c).root, c.origin).href
  return {
    // insufficient_scope means signed in but not permitted: 403 (RFC 6750 3.1).
    status: BEARER_STATUS[error],
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'www-authenticate': `Bearer error="${error}", resource_metadata="${metadata}"`,
    },
    body: JSON.stringify({
      error,
      message: MESSAGES[error](metadata),
      resource_metadata: metadata,
    }),
  }
}

function facts(c) {
  const p = metadataPaths(c)
  return {
    mcp: mcpUrl(c),
    metaRoot: new URL(p.root, c.origin).href,
    metaPath: p.path ? new URL(p.path, c.origin).href : null,
  }
}

const RULES = [
  'Re-read state before acting again. After a timeout or an unclear error, read first; never re-post a write, because it may already have happened.',
  'Unknown query parameters on the MCP URL are ignored (for example a client-added `?codemode=false`), so they never change behavior or cause an error.',
]

export function serverInstructions(c) {
  assertConfigured(c)
  return [
    `${c.name}: ${c.purpose}`,
    `Scopes: ${c.scopes.map((s) => `${s.name} (${s.what})`).join(', ')}. Access tokens last ${c.accessTokenLifetime}; refresh ${c.refreshLifetime}. Sign-in details: ${new URL(metadataPaths(c).path ?? metadataPaths(c).root, c.origin).href}.`,
    `Start with \`${c.firstCall.tool}\`: it ${c.firstCall.why}.`,
    `Limits: ${c.limits}.`,
    ...RULES,
    ...errorRows(c),
  ].join('\n')
}

export function llmsTxt(c) {
  assertConfigured(c)
  const f = facts(c)
  const md = (s) => String(s).replace(/[\r\n]+/g, ' ')
  return `# ${md(c.name)}

> ${md(c.purpose)}

## For agents

- MCP server (Streamable HTTP): ${f.mcp}
- Sign-in: OAuth 2.1 with PKCE (S256). Register your client with Dynamic Client Registration at the authorization server (${safeUrl(c.authorizationServer)}); its metadata is at ${authServerMetadataUrl(c.authorizationServer)}.
- Protected-resource metadata: ${f.metaRoot}${f.metaPath ? ` and ${f.metaPath}` : ''}
- Scopes: ${c.scopes.map((s) => `\`${md(s.name)}\` (${md(s.what)})`).join(', ')}. Ask only for what the task needs.
- Lifetimes: access tokens ${md(c.accessTokenLifetime)}; refresh ${md(c.refreshLifetime)}.
- First call: \`${md(c.firstCall.tool)}\`, which ${md(c.firstCall.why)}.
- Limits: ${md(c.limits)}.

## Rules

${[...RULES, ...errorRows(c)].map((r) => `- ${md(r)}`).join('\n')}

## More

- [Agent docs](${safeUrl(c.docsUrl)})
`
}

export function forAgentsBlock(c) {
  assertConfigured(c)
  const f = facts(c)
  const code = (s) => `<code>${esc(s)}</code>`
  const rule = (r) => esc(r).replace(/`([^`]+)`/g, '<code>$1</code>')
  return `<section class="for-agents" aria-labelledby="for-agents-title">
  <h2 id="for-agents-title">For agents</h2>
  <p>${esc(c.purpose)}</p>
  <dl>
    <dt>MCP server</dt><dd>${code(f.mcp)}</dd>
    <dt>Sign-in</dt><dd>OAuth 2.1 with PKCE (S256) and Dynamic Client Registration. Metadata: ${code(f.metaRoot)}${f.metaPath ? ` and ${code(f.metaPath)}` : ''}</dd>
    <dt>Scopes</dt><dd><ul>${c.scopes.map((s) => `<li>${code(s.name)}: ${esc(s.what)}</li>`).join('')}</ul></dd>
    <dt>Lifetimes</dt><dd>Access tokens ${esc(c.accessTokenLifetime)}; refresh ${esc(c.refreshLifetime)}.</dd>
    <dt>First call</dt><dd>${code(c.firstCall.tool)}: ${esc(c.firstCall.why)}.</dd>
    <dt>Limits</dt><dd>${esc(c.limits)}.</dd>
  </dl>
  <ul class="for-agents-rules">${[...RULES, ...errorRows(c)].map((r) => `<li>${rule(r)}</li>`).join('')}</ul>
  <p>Machine-readable: <a href="/llms.txt">/llms.txt</a> · <a href="${esc(safeUrl(c.docsUrl))}">Agent docs</a></p>
</section>`
}
