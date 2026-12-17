// Consent screen template (guides/consent-screen.md). Pure functions that return HTML strings.
// No JavaScript reaches the browser. Every value is escaped here, so callers pass raw data.
// The data comes from your OAuth server after it has validated the request; this file never
// decides what is allowed. See the integration contract in the guide.

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g

// Escapes for HTML text and double-quoted attributes. Strips control and bidi characters so a
// name can't reorder or hide nearby text.
export function esc(value) {
  return String(value ?? '').replace(CONTROL, '').replace(/[&<>"'`]/g, (c) => `&#${c.charCodeAt(0)};`)
}

// Client names are self-asserted at registration. Show them short, escaped and labelled.
export function displayName(name, max = 60) {
  const clean = String(name ?? '').replace(CONTROL, '').replace(/\s+/g, ' ').trim()
  if (!clean) return 'An unnamed app'
  const chars = Array.from(clean) // by code point, so an emoji is never split
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : clean
}

// Response headers. No scripts at all. Browsers (Chromium confirmed) apply `form-action` to the
// redirect after a form post too, so list where the decision may land:
//   consent screen: headers(origin of the validated redirect URI)
//   handle screen:  headers('https:'), because the PDS origin isn't known until the handle resolves
//   error pages:    headers()
export function headers(formTarget = '') {
  let target = ''
  if (formTarget === 'https:') target = ' https:'
  else if (formTarget) {
    const u = new URL(formTarget)
    if (!['https:', 'http:'].includes(u.protocol) || u.origin !== formTarget) throw new Error('form target must be an origin')
    target = ` ${u.origin}`
  }
  return {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': `default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'${target}; frame-ancestors 'none'; base-uri 'none'`,
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  }
}
export const HEADERS = headers()

function shell({ brand, title, body, stylesheet = '/consent.css' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(brand.name)}</title>
<link rel="stylesheet" href="${esc(stylesheet)}">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="brand"><span class="brand-mark" aria-hidden="true">${esc(brand.mark ?? brand.name.slice(0, 1))}</span><span class="brand-name">${esc(brand.name)}</span></header>
<main id="main" class="page">
<section class="card" aria-labelledby="title">
${body}
</section>
</main>
</body>
</html>
`
}

const hidden = (name, value) => `<input type="hidden" name="${esc(name)}" value="${esc(value)}">`

// Screen 1, served by your issuer: ask which account to sign in with, then send the person to
// their own PDS. The PDS shows its own sign-in screen; you don't style it.
export function renderHandleEntry({ brand, interaction, csrf, error = '', handle = '', action = '/consent/start' }) {
  const errId = error ? ' aria-describedby="handle-error" aria-invalid="true"' : ''
  return shell({
    brand,
    title: 'Sign in',
    body: `<h1 id="title">Sign in with your account</h1>
<p>Enter your handle. You'll sign in on your own account's server, then come back here to review access.</p>
<form method="post" action="${esc(action)}" class="stack">
${hidden('interaction', interaction)}${hidden('csrf', csrf)}
<label for="handle">Handle</label>
<input id="handle" name="handle" type="text" inputmode="url" autocomplete="username" autocapitalize="none" spellcheck="false" required placeholder="name.example.com" value="${esc(handle)}"${errId}>
${error ? `<p id="handle-error" class="error" role="alert">${esc(error)}</p>` : ''}
<div class="actions"><button type="submit" class="primary">Continue</button></div>
</form>`,
  })
}

// Screen 2, served by your issuer after the person signed in upstream. `view` must come from
// your server's validated state, never from query parameters:
//   client: { name }                     self-asserted, from registration
//   redirectHost                         host of the validated, registered redirect URI
//   account: { handle, did }             the account that just signed in
//   permissions: [string]                plain-language lines, one per granted scope
//   lifetime: string | null              only what your server's policy actually enforces
//   revoke: string | null                where the person can disconnect
//   interaction, csrf                    bound to this browser and this issuer
export function renderConsent({ brand, client, redirectHost, account, permissions, lifetime = null, revoke = null, interaction, csrf, action = '/consent/decide' }) {
  const name = displayName(client?.name)
  // Handle only: a DID means nothing to most people. Without one, say nothing rather than guess.
  const who = account?.handle ? `@${account.handle}` : ''
  const note = [lifetime, revoke].filter(Boolean)
  return shell({
    brand,
    title: 'Review access',
    body: `<h1 id="title">Allow access to your account?</h1>
<div class="client">
<p class="client-name"><strong>${esc(name)}</strong> <span class="badge">Unverified app</span></p>
<p class="muted">The app chose this name itself. ${esc(brand.name)} hasn't checked it.</p>
</div>
<div class="redirect">
<p class="label">After you choose, you go to</p>
<p class="host">${esc(redirectHost)}</p>
</div>
${who ? `<p class="account">Signed in as <strong>${esc(who)}</strong></p>` : ''}
<h2 class="label">It will be able to</h2>
<ul class="permissions">
${permissions.map((p) => `<li>${esc(p)}</li>`).join('\n')}
</ul>
${note.length ? `<p class="note">${note.map(esc).join(' ')}</p>` : ''}
<form method="post" action="${esc(action)}" class="actions">
${hidden('interaction', interaction)}${hidden('csrf', csrf)}
<button type="submit" name="decision" value="deny" class="secondary">Cancel</button>
<button type="submit" name="decision" value="allow" class="primary">Allow</button>
</form>`,
  })
}
