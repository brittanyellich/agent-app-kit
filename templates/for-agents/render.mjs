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
  accessTokenLifetime: '1 hour',
  refreshLifetime: '30 days without use; renewing resets it',
  firstCall: { tool: 'whoami', why: 'confirms which account you are acting for and what you may do' },
  limits: '60 tool calls a minute per connection; replies over 1 MiB are refused',
  docsUrl: 'https://notes.example/docs/agents',
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ESC[ch])

// Links and advertised URLs must be https (or http on a loopback host for local testing).
export function safeUrl(u) {
  const url = new URL(u)
  const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) throw new TypeError(`not an https URL: ${url.protocol}`)
  return String(u) // validated, returned as written (an issuer must match exactly)
}

const BEARER_ERRORS = new Set(['invalid_request', 'invalid_token', 'insufficient_scope'])

export function mcpUrl(c) {
  return safeUrl(new URL(c.mcpPath, c.origin).href)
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
  if (!BEARER_ERRORS.has(error)) throw new TypeError('unknown bearer error code')
  const metadata = new URL(metadataPaths(c).path ?? metadataPaths(c).root, c.origin).href
  return {
    // insufficient_scope means signed in but not permitted: 403 (RFC 6750 3.1).
    status: error === 'insufficient_scope' ? 403 : 401,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'www-authenticate': `Bearer error="${error}", resource_metadata="${metadata}"`,
    },
    body: JSON.stringify({
      error,
      message: error === 'insufficient_scope' ? `Signed in, but this needs more access than was granted. Scopes are listed in the protected-resource metadata at ${metadata}.` : `Sign in first. OAuth details are in the protected-resource metadata at ${metadata}.`,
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
  'A 401 means sign in (or renew) through OAuth; follow `resource_metadata` in the `WWW-Authenticate` header. A 403 means you are signed in but not allowed; asking again won\'t help.',
  'A 429 carries `Retry-After`; wait that long before the next call.',
]

export function serverInstructions(c) {
  return [
    `${c.name}: ${c.purpose}`,
    `Scopes: ${c.scopes.map((s) => `${s.name} (${s.what})`).join(', ')}. Access tokens last ${c.accessTokenLifetime}; refresh ${c.refreshLifetime}. Sign-in details: ${new URL(metadataPaths(c).path ?? metadataPaths(c).root, c.origin).href}.`,
    `Start with \`${c.firstCall.tool}\`: it ${c.firstCall.why}.`,
    `Limits: ${c.limits}.`,
    ...RULES,
  ].join('\n')
}

export function llmsTxt(c) {
  const f = facts(c)
  const md = (s) => String(s).replace(/[\r\n]+/g, ' ')
  return `# ${md(c.name)}

> ${md(c.purpose)}

## For agents

- MCP server (Streamable HTTP): ${f.mcp}
- Sign-in: OAuth 2.1 with PKCE (S256). Register your client with Dynamic Client Registration at the authorization server (${md(c.authorizationServer)}); its metadata is at /.well-known/oauth-authorization-server.
- Protected-resource metadata: ${f.metaRoot}${f.metaPath ? ` and ${f.metaPath}` : ''}
- Scopes: ${c.scopes.map((s) => `\`${md(s.name)}\` (${md(s.what)})`).join(', ')}. Ask only for what the task needs.
- Lifetimes: access tokens ${md(c.accessTokenLifetime)}; refresh ${md(c.refreshLifetime)}.
- First call: \`${md(c.firstCall.tool)}\`, which ${md(c.firstCall.why)}.
- Limits: ${md(c.limits)}.

## Rules

${RULES.map((r) => `- ${r}`).join('\n')}

## More

- [Agent docs](${safeUrl(c.docsUrl)})
`
}

export function forAgentsBlock(c) {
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
  <ul class="for-agents-rules">${RULES.map((r) => `<li>${rule(r)}</li>`).join('')}</ul>
  <p>Machine-readable: <a href="/llms.txt">/llms.txt</a> · <a href="${esc(safeUrl(c.docsUrl))}">Agent docs</a></p>
</section>`
}
