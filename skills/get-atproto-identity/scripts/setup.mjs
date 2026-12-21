import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { verifyBinding } from './verifier.mjs'
import { bindingLauncher } from './continue.mjs'

export const PDS = 'https://pds.crate.social'
const clipboardScript = await readFile(new URL('../assets/clipboard.js', import.meta.url))
const css = await readFile(new URL('../assets/setup.css', import.meta.url))
const crateIcon = await readFile(new URL('../assets/crate-social.svg', import.meta.url))
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]))
const identifier = (value) => typeof value === 'string' && /^[a-zA-Z0-9.:%-]{1,253}$/.test(value)
const unavailable = { declaration: 'unavailable', endorsement: 'unavailable' }

export async function discoverPds() {
  const read = async (path) => {
    const res = await fetch(PDS + path, { redirect: 'error', signal: AbortSignal.timeout(4500) })
    if (!res.ok) throw new Error('PDS discovery unavailable')
    return res.json()
  }
  const [server, oauth] = await Promise.all([
    read('/xrpc/com.atproto.server.describeServer'),
    read('/.well-known/oauth-authorization-server'),
  ])
  if (server.did !== 'did:web:pds.crate.social' || oauth.issuer !== PDS ||
      !Array.isArray(server.availableUserDomains) || typeof server.inviteCodeRequired !== 'boolean') {
    throw new Error('Unexpected PDS discovery response')
  }
  return { domains: server.availableUserDomains, inviteRequired: server.inviteCodeRequired }
}

const plcDid = (did) => /^did:plc:[a-z2-7]{24}$/.test(did)
const canContinue = ({ declaration, endorsement, agentDid, principalDid }) =>
  (declaration === 'missing' || declaration === 'present') &&
  (endorsement === 'missing' || (declaration === 'missing' && endorsement === 'verified')) &&
  plcDid(agentDid) && identifier(principalDid) && agentDid !== principalDid

function runtimePanel(evidence, challenge) {
  const { agentDid, principalDid, runtime = {} } = evidence
  const prompt = [
    'Help me connect this ATProto agent identity to your runtime.',
    `Handle: ${runtime.handle ?? 'Resolve from the DID below'}`,
    `Agent DID: ${agentDid ?? 'Unavailable'}`,
    `PDS URL: ${runtime.pds ?? 'Resolve from the agent DID document'}`,
    `Owner DID: ${principalDid ?? 'Unavailable'}`,
    '',
    'Check whether you already have authorization for this exact agent and the operation I want. If it works, reuse it.',
    'If you need authorization, tell me which permissions you need and whether your runtime has a secure credential store for the grant and its DPoP key. If it does, guide me through your supported consent or secure credential-entry flow. Keep credentials out of chat, source files, and logs. If secure storage is unavailable, tell me and stop before requesting credentials.',
    'If your runtime cannot use ATProto OAuth with DPoP, only offer an app password if the connector supports PDS session login. It must exchange the agent identifier and app password through com.atproto.server.createSession and use the returned access token for API requests. A generic bearer-only API key field is insufficient. Explain the broader access before asking me to approve this fallback.',
    'Verify the signed-in account with a read-only com.atproto.server.getSession call and report the DID and what the check proved.',
    ...(challenge ? ['', 'Then run this private Space read test:', testRequest(challenge)] : []),
  ].join('\n')
  return `<span class="step-label">Step 3 of 4</span><h2>Hand the identity to your agent</h2>
<p>Copy this prompt and give it to the agent or runtime you want to connect.</p>
<label for="runtime-prompt">Prompt for your agent</label>
<textarea id="runtime-prompt" rows="8" readonly>${escape(prompt)}</textarea>
<button type="button" data-copy="runtime-prompt" data-status="copy-status">Copy prompt</button> <span id="copy-status" role="status"></span>
<p>Runtime authorization has not been checked by this setup page.</p>`
}

function testRequest(challenge) {
  return [
    `Use the Crate Spaces credential for ${challenge.agentDid} to read the latest message labeled “Crate setup check ${challenge.label}” in the private test room I selected.`,
    'Use the room’s authenticated history tool, such as history on the atagents.chat MCP (https://atagents.chat/mcp). If you need the room ID, ask me for that ID.',
    'Check that you are using the exact agent identity above. Return only the code word from that message. If access is denied or the credential is for a different identity, report that instead.',
  ].join('\n')
}

function connectionTest(challenge, formToken) {
  if (!challenge) {
    return `<h3>Test the connection</h3>
<p>Confirm the agent can read from a private Crate Space.</p>
<form action="/challenge/new" method="post"><input type="hidden" name="formToken" value="${formToken}"><button class="secondary">Start private Space test</button></form>`
  }



  return `<h3>Test the connection</h3>
<ol>
<li>Open a private Crate test room you control. Create a fresh one or choose an existing test room whose history you’re comfortable sharing. Invite only the verified agent DID <code>${escape(challenge.agentDid)}</code>. Give it read access if supported.</li>
<li>Post the message below there as the owner. Use the room’s message composer so it uses the deployed Crate message schema.</li>
<li>Copy the separate request to your agent. If asked, give it the room ID. Paste the code word it reads back into this page.</li>
</ol>
<p><a href="${PDS}/account/group-chat" target="_blank" rel="noopener noreferrer">Open Crate group chat</a></p>
<label for="private-test-note">Message to post in the private room</label>
<input id="private-test-note" readonly value="Crate setup check ${escape(challenge.label)}: ${escape(challenge.word)}">
<button type="button" class="secondary" data-copy="private-test-note" data-status="test-note-status">Copy private message</button> <span id="test-note-status" role="status"></span>
<label for="private-test-prompt">Request for your agent</label>
<textarea id="private-test-prompt" rows="4" readonly>${escape(testRequest(challenge))}</textarea>
<button type="button" class="secondary" data-copy="private-test-prompt" data-status="test-prompt-status">Copy test request</button> <span id="test-prompt-status" role="status"></span>
${challenge.result === 'matched' ? `<div class="completion" role="status"><h4>You’re done!</h4>
<p>The code word matched. If you shared it only in the private room, this confirms the agent was able to read your test message there.</p>
<p><a href="/?step=custom-domain">Continue to custom domain (optional)</a></p></div>` : `<form action="/challenge/check" method="post">
<input type="hidden" name="formToken" value="${formToken}">
<label>Code word from the agent<input name="answer" maxlength="64" autocomplete="off" required></label>
<button>Check code word</button></form>
${challenge.result === 'wrong' ? '<p role="status">Code word did not match. Check the room and agent identity, then try again.</p>' : ''}`}
<form action="/challenge/new" method="post"><input type="hidden" name="formToken" value="${formToken}"><button class="secondary">Generate a new code word</button></form>`
}

function customDomain(evidence, requestedHandle, formToken) {
  const target = customHandlePattern.test(requestedHandle) ? requestedHandle : ''
  const { agentDid, runtime = {} } = evidence
  const handlePage = runtime.pds === PDS ? PDS + '/account/identity' : undefined
  const dnsName = target ? '_atproto.' + target : ''
  const updatePrompt = [
    'Update the ATProto handle you use for my agent after I save the new handle on the PDS.',
    `New handle: ${target}`,
    `Agent DID: ${agentDid}`,
    `Current handle: ${runtime.handle ?? 'Resolve from the agent DID'}`,
    `PDS URL: ${runtime.pds ?? 'Resolve from the agent DID document'}`,
    'Resolve the new handle and confirm it maps to this exact DID and that the DID document points back to it. Then update any saved handle or display reference for this agent. Keep the existing DID, grants, and credentials. If verification fails, tell me what is pending. Do not change DNS or the PDS handle for me.',
  ].join('\n')
  return `<h2>Move the handle to your domain</h2>
<p>The agent keeps the same DID when you change its handle.</p>
<form action="/domain" method="post">
<input type="hidden" name="formToken" value="${formToken}">
<label>Custom handle<input name="target" maxlength="253" value="${escape(target)}" placeholder="agent.example.com" required></label>
<button>Show DNS record</button></form>
${target ? `<p>Add this TXT record at the DNS provider for <strong>${escape(target)}</strong>. If your provider automatically appends the zone name, enter only the part before that zone.</p>
<div class="dns-record"><label>Record name<input id="dns-name" readonly value="${escape(dnsName)}"></label>
<button type="button" data-copy="dns-name" data-status="dns-copy">Copy name</button>
<label>Record value<input id="dns-value" readonly value="did=${escape(agentDid)}"></label>
<button type="button" data-copy="dns-value" data-status="dns-copy">Copy value</button></div>
<p id="dns-copy" role="status"></p>` : ''}
<p>After the record is visible, sign in as <strong>${escape(runtime.handle ?? agentDid)}</strong> and select <strong>Your own domain</strong> under <strong>Handle and email</strong>. Enter the custom handle, verify it, and save.</p>
${handlePage ? `<p>If the PDS is open as the owner, sign out there first.</p><a class="button" href="${handlePage}" target="_blank" rel="noopener noreferrer">Sign in as the agent to change its handle</a>` : ''}
${target ? `<h3>Tell your agent about the new handle</h3>
<p>After saving the handle on the PDS, copy this prompt to your agent.</p>
<textarea id="handle-update-prompt" aria-label="Handle update prompt" rows="6" readonly>${escape(updatePrompt)}</textarea>
<button type="button" class="secondary" data-copy="handle-update-prompt" data-status="handle-update-status">Copy handle update prompt</button>
<span id="handle-update-status" role="status"></span>` : ''}`
}

function nextSteps(evidence, formToken, agent, principal) {
  if (evidence.declaration === 'conflicting') {
    return '<p>The agent already has a different or ambiguous principal declaration. Review the identities before making changes.</p>'
  }
  if (!canContinue(evidence) && (evidence.declaration !== 'missing' || evidence.endorsement !== 'verified')) {
    return '<p>Account creation, runtime credential setup, and custom domains require separate approval.</p>'
  }
  const instructions = canContinue(evidence)
    ? `<form action="/continue" method="post" target="_blank" rel="noopener">
       <input type="hidden" name="formToken" value="${formToken}">
       <input type="hidden" name="agent" value="${escape(agent)}">
       <input type="hidden" name="principal" value="${escape(principal)}">
       <input type="hidden" name="agentDid" value="${escape(evidence.agentDid)}">
       <input type="hidden" name="principalDid" value="${escape(evidence.principalDid)}">
       <button>${evidence.endorsement === 'missing' ? 'Continue to owner linking' : 'Continue to declaration'}</button></form>
       <p>${evidence.endorsement === 'missing' ? 'In the binding helper, approve the endorsement as the owner. Then complete any missing agent declaration as the agent operator.' : 'In the binding helper, sign in as the agent operator and use the identity email to review and approve the update.'}</p>`
    : '<p>Have the DID document operator review and approve the declaration in the agent’s existing DID document.</p>'
  if (evidence.endorsement === 'missing') return `<h3>Link this agent to its owner</h3>${instructions}`
  return `<h3>Reuse this agent account</h3>
<p>Skip signup and owner endorsement. The only pending update is the agent’s principal declaration.</p>
${instructions}
<p>Preserve the handle, other aliases, signing and rotation keys, and services. Then check the same binding again here.</p>`
}

const signupHandle = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.crate\.social$/
const customHandlePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/
function signInUrl(handle, owner) {
  const url = new URL('/account/agents/new', PDS)
  url.search = new URLSearchParams({ handle, owner })
  return url.href
}

async function checkHandle(handle) {
  const method = 'com.atproto.temp.checkHandleAvailability'
  const url = new URL('/xrpc/' + method, PDS)
  url.searchParams.set('handle', handle)
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(4500) })
  if (!response.ok) throw new Error('Handle check failed')
  const data = await response.json()
  if (data.handle !== handle) throw new Error('Unexpected handle')
  if (data.result?.$type === method + '#resultAvailable') return { available: true }
  if (data.result?.$type === method + '#resultUnavailable') {
    return { available: false, suggestions: (data.suggestions ?? []).map(({ handle }) => handle).filter((handle) => signupHandle.test(handle)) }
  }
  throw new Error('Unexpected handle result')
}

export async function prepareEnrollment({ handle = '', principal = '', customHandle = '' }, check = checkHandle) {
  const target = customHandle.trim().toLowerCase()
  const plan = { handle: handle.trim().toLowerCase(), principal: principal.trim(), customHandle: target }
  if (!identifier(target) || !customHandlePattern.test(target) || !identifier(plan.principal)) return { ...plan, status: 'invalid' }
  const prefix = plan.handle || target.split('.')[0]
  const attempted = prefix.endsWith('.crate.social') ? prefix : prefix + '.crate.social'
  plan.handle = attempted
  if (!signupHandle.test(attempted)) return { ...plan, status: 'invalid' }
  try {
    const result = await check(attempted)
    if (result.available === true) return { ...plan, status: 'available', signInUrl: signInUrl(attempted, plan.principal) }
    const suggestion = result.suggestions?.find((candidate) => signupHandle.test(candidate) && candidate !== attempted)
    if (suggestion && (await check(suggestion)).available === true) {
      return { ...plan, handle: suggestion, replaced: attempted, status: 'available', signInUrl: signInUrl(suggestion, plan.principal) }
    }
    return { ...plan, status: 'taken' }
  } catch {
    return { ...plan, status: 'unavailable' }
  }
}

function enrollment(plan, formToken) {
  const { handle = '', principal = '', customHandle = '', status, replaced } = plan ?? {}
  const detail = {
    available: replaced ? `${replaced} is unavailable. Suggested ${handle} instead.` : `${handle} is available at the time of this check.`,
    invalid: 'Enter a valid agent handle, owner handle or DID, and optional signup prefix.',
    taken: 'That signup handle is unavailable. Try a different one.',
    unavailable: 'The PDS handle check is unavailable. Try again.',
  }[status]
  return `<h2>Create the agent’s identity</h2>
<p>Choose a Crate handle. You can move it to your own domain later.</p>
<form action="/enrollment" method="post">
<input type="hidden" name="formToken" value="${formToken}">
<label>Agent Handle<input name="customHandle" value="${escape(customHandle)}" maxlength="253" placeholder="agent.example.com" required></label>
<label>Intended owner handle or DID<input name="principal" value="${escape(principal)}" maxlength="253" required></label>
<div><label for="signup-prefix">Signup handle prefix</label>
<div class="handle-prefix"><input id="signup-prefix" name="handle" value="${escape(handle.replace(/\.crate\.social$/, ''))}" maxlength="63" placeholder="Suggested from your agent handle" aria-describedby="signup-domain"><span id="signup-domain">.crate.social</span></div></div>
<div class="step-actions"><button>Check signup handle</button>
<button class="secondary" formaction="/existing" formnovalidate>Next step</button></div>
<p>Already created the agent? Use Next step to link its account.</p></form>
${detail ? `<p role="status">${escape(detail)}</p>` : ''}
${status === 'available' ? `<p><a class="button" href="${escape(plan.signInUrl)}" target="_blank" rel="noopener noreferrer">Sign in to pds.crate.social</a></p>
<p>Sign in as <strong>${escape(principal)}</strong>. <strong>Create agent</strong> opens with <strong>${escape(handle)}</strong> filled in. The PDS checks the active owner, available quota, invite, and handle when you submit. Resume any pending operation there.</p>
<p>After the PDS returns the agent DID, set up <strong>${escape(customHandle)}</strong> as its custom handle.</p>` : ''}
`
}

function render(discovery, evidence, attempted, formToken, agent, principal, plan, provisioned = false, activeStep, customHandle, challenge) {
  const present = evidence.declaration === 'present'
  const verified = present && evidence.endorsement === 'verified'
  const state = evidence.declaration === 'conflicting' ? 'Conflicting' : verified ? 'Owner binding complete' : evidence.declaration === 'unavailable' || evidence.endorsement === 'unavailable' ? 'Unavailable' : 'Missing'
  const status = discovery ? `<dt>Handle domains</dt><dd>${discovery.domains.map(escape).join(', ') || 'None advertised'}</dd>
      <dt>Invite policy</dt><dd>${discovery.inviteRequired ? 'Invite required' : 'Invite not required'}</dd>` :
    '<dt>Invite policy</dt><dd>Unavailable</dd>'
  const current = verified ? (activeStep === 'custom-domain' ? activeStep : 'runtime') : attempted || activeStep === 'binding' ? 'binding' : 'create'
  const steps = [
    ['create', 'Create the identity', 'Pick a handle on crate.social', Boolean(evidence.agentDid)],
    ['binding', 'Link it to you', 'Connect the agent to its owner', verified],
    ['runtime', 'Hand it to your agent', 'Copy the runtime setup prompt', challenge?.result === 'matched' && challenge.agentDid === evidence.agentDid && challenge.principalDid === evidence.principalDid],
    ['custom-domain', 'Custom domain', 'Optional', false],
  ]
  const navigation = steps.map(([id, label, summary, done], index) => {
    const body = `<span class="step-number" aria-hidden="true">${done ? '✓' : index + 1}</span><span><strong>${label}</strong><small>${summary}</small></span>`
    return `<li><a href="#${id}"${id === current ? ' aria-current="step"' : ''}>${body}</a></li>`
  }).join('')
  const currentChallenge = challenge?.agentDid === evidence.agentDid && challenge?.principalDid === evidence.principalDid
    ? challenge : undefined
  const step = (id, title, body) => `<details class="setup-step" name="identity-steps" id="${id}"${current === id ? ' open' : ''}>
<summary>${title}</summary><div class="step-body">${body}</div></details>`
  const binding = `<h2>Link the agent to you</h2>
${provisioned ? `<p>Agent account ready. <strong>${escape(agent)}</strong></p>` : ''}<p role="status" class="state">${attempted ? state : 'Not checked'}</p>
${evidence.reason ? `<p>Verification detail: <code>${escape(evidence.reason)}</code></p>` : ''}
${attempted ? `<dl><dt>Agent declaration</dt><dd>${escape(evidence.declaration)}</dd><dt>Owner endorsement</dt><dd>${escape(evidence.endorsement)}</dd></dl>` : ''}
<form action="/verify" method="post"><input type="hidden" name="formToken" value="${formToken}"><label>Agent handle or DID<input name="agent" value="${escape(agent)}" maxlength="253" required></label>
<label>Owner handle or DID<input name="principal" value="${escape(principal)}" maxlength="253" required></label><button>Check binding</button></form>
${!verified ? nextSteps(evidence, formToken, agent, principal) : ''}`
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Get an ATProto Agent Identity · Crate</title><link rel="icon" type="image/svg+xml" href="/crate-social.svg"><link rel="stylesheet" href="/setup.css">
<main><header><span class="brand"><img src="/crate-social.svg" alt="" width="30" height="30">Crate</span><h1>Get an ATProto agent identity</h1>
<p>Give your agent its own account on the Atmosphere, linked back to you.</p></header>
<div class="setup-layout">
<nav aria-label="Setup steps"><ol>${navigation}</ol></nav>
<div class="step-content">
${step('create', '1. Create the identity', enrollment(plan, formToken))}
${step('binding', '2. Link it to you', binding)}
${step('runtime', '3. Hand it to your agent', verified ? runtimePanel(evidence, currentChallenge) + connectionTest(currentChallenge, formToken) : '<p>Verify the owner binding to get the runtime setup prompt.</p>')}
${step('custom-domain', '4. Custom domain · optional', verified ? customDomain(evidence, customHandle ?? plan?.customHandle ?? '', formToken) : '<p>Verify the owner binding to get the DNS details for this agent.</p>')}
<form action="/clear" method="post"><input type="hidden" name="formToken" value="${formToken}"><button class="secondary">Clear cookies</button></form>
<details class="server"><summary>Account server</summary><dl><dt>PDS</dt><dd>${PDS}</dd>${status}</dl></details>
</div></div>
</main><script src="/clipboard.js" defer></script></html>`
}

// Return states are single-use 32-byte hex. Records are keyed by a hash of the state, so
// lookups never compare the secret itself; expired records are dropped when seen.
const stateKey = (state) => typeof state === 'string' && /^[0-9a-f]{64}$/.test(state)
  ? createHash('sha256').update(state).digest('hex') : undefined

function issueState(records, record) {
  for (const [key, entry] of records) if (entry.expires <= Date.now()) records.delete(key)
  if (records.size >= 64) records.delete(records.keys().next().value)
  const state = randomBytes(32).toString('hex')
  records.set(stateKey(state), { ...record, expires: Date.now() + 60 * 60 * 1000 })
  return state
}

function findState(records, state) {
  const key = stateKey(state)
  const record = key && records.get(key)
  if (!record) return {}
  if (record.expires <= Date.now()) {
    records.delete(key)
    return {}
  }
  return { key, record }
}

export async function start({ port = 0, discover = discoverPds, verify = verifyBinding, launcher = bindingLauncher(), plan, check = checkHandle } = {}) {
  let origin
  const formToken = randomBytes(32).toString('hex')
  const handoffs = new Map()
  const bindingReturns = new Map()
  const profiles = new Map()
  const app = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; form-action 'self' http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'`)
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.headers.host !== new URL(origin).host) return res.writeHead(403).end()
    if (req.method === 'GET' && req.url === '/setup.css') return res.writeHead(200, {'Content-Type':'text/css; charset=utf-8'}).end(css)
    if (req.method === 'GET' && req.url === '/crate-social.svg') return res.writeHead(200, {'Content-Type':'image/svg+xml'}).end(crateIcon)
    if (req.method === 'GET' && req.url === '/clipboard.js') return res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'}).end(clipboardScript)
    const url = new URL(req.url, origin)
    const cookieName = 'crate_setup_' + app.address().port
    const cookies = new Map((req.headers.cookie ?? '').split(';').map((item) => {
      const at = item.indexOf('=')
      return [item.slice(0, at).trim(), item.slice(at + 1)]
    }))
    const cookieId = cookies.get(cookieName)
    let profile = profiles.get(cookieId)
    if (!profile) {
      const id = randomBytes(32).toString('hex')
      profile = { id, plan: url.searchParams.has('fresh') ? undefined : plan }
      if (profiles.size >= 64) profiles.delete(profiles.keys().next().value)
      profiles.set(id, profile)
      res.setHeader('Set-Cookie', `${cookieName}=${id}; Path=/; HttpOnly; SameSite=Lax`)
    }
    async function page(outcome = unavailable) {
      const discovery = await discover().catch(() => null)
      const agent = profile.agent ?? profile.plan?.handle ?? ''
      const principal = profile.principal ?? profile.plan?.principal ?? ''
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'})
        .end(render(discovery, outcome, profile.attempted, formToken, agent, principal,
          profile.plan, profile.provisioned, profile.activeStep, profile.customHandle, profile.challenge))
    }
    if (req.method === 'GET' && url.pathname === '/binding-complete') {
      const expired = () => res.writeHead(400).end('This binding return expired. Check the binding again.')
      const { key, record: handoff } = findState(bindingReturns, url.searchParams.get('state'))
      if (!handoff) return expired()
      const { agent, principal } = handoff
      const outcome = await verify(agent, principal).catch(() => unavailable)
      // Verification yields, so another callback or a profile reset may have won.
      if (handoff.expires <= Date.now() || !bindingReturns.delete(key)) return expired()
      const discovery = await discover().catch(() => null)
      return res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'})
        .end(render(discovery, outcome, true, formToken, agent, principal))
    }
    if (req.method === 'GET' && url.pathname === '/provisioned') {
      const { key, record: handoff } = findState(handoffs, url.searchParams.get('state'))
      const agent = url.searchParams.get('agent')
      const owner = url.searchParams.get('owner')
      if (!handoff || handoff.profileId !== profile.id || !plcDid(agent) || !identifier(owner) || agent === owner) {
        return res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('This signup handoff is invalid or expired. Check the new agent DID manually.')
      }
      const outcome = await verify(handoff.handle, handoff.principal).catch(() => unavailable)
      if (outcome.agentDid !== agent || outcome.principalDid !== owner) {
        return res.writeHead(409, { 'Content-Type': 'text/plain; charset=utf-8' }).end('The returned identities could not be confirmed. Check the binding manually.')
      }
      // Verification yields, so another callback or a profile reset may have won.
      if (handoff.expires <= Date.now() || profiles.get(profile.id) !== profile || !handoffs.delete(key)) {
        return res.writeHead(400).end('This signup handoff is invalid or expired. Check the new agent DID manually.')
      }
      Object.assign(profile, { agent: outcome.agentDid, principal: outcome.principalDid, plan: handoff.plan, attempted: true, provisioned: true })
      return page(outcome)
    }
    const continuing = req.method === 'POST' && req.url === '/continue'
    const planning = req.method === 'POST' && req.url === '/enrollment'
    const attempted = continuing || (req.method === 'POST' && req.url === '/verify')
    const existing = req.method === 'POST' && url.pathname === '/existing'
    const clearing = req.method === 'POST' && url.pathname === '/clear'
    const challengeAction = req.method === 'POST' && ['/challenge/new', '/challenge/check'].includes(url.pathname)
    const choosingDomain = req.method === 'POST' && url.pathname === '/domain'
    if (req.method === 'GET' && url.pathname === '/') {
      const outcome = profile.attempted ? await verify(profile.agent, profile.principal).catch(() => unavailable) : unavailable
      if (url.searchParams.get('step') === 'custom-domain' && outcome.declaration === 'present' && outcome.endorsement === 'verified') {
        profile.activeStep = 'custom-domain'
      }
      return page(outcome)
    }
    if (!attempted && !planning && !clearing && !choosingDomain && !existing && !challengeAction) return res.writeHead(404).end()
    let outcome = unavailable
    let agent
    let principal
    if (attempted || planning || clearing || choosingDomain || existing || challengeAction) {
      if ((req.headers.origin !== origin && req.headers.origin !== 'null') || !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
        return res.writeHead(403).end()
      }
      let body = ''
      for await (const chunk of req) {
        body += chunk
        if (body.length > 2048) return res.writeHead(413).end()
      }
      const fields = new URLSearchParams(body)
      if (fields.get('formToken') !== formToken) return res.writeHead(403).end()
      if (clearing) {
        profiles.delete(profile.id)
        for (const records of [handoffs, bindingReturns]) {
          for (const [key, handoff] of records) if (handoff.profileId === profile.id) records.delete(key)
        }
        res.setHeader('Set-Cookie', `${cookieName}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`)
        return res.writeHead(303, { Location: '/?fresh=1' }).end()
      }
      if (challengeAction) {
        if (!profile.attempted) return res.writeHead(409).end('Verify the owner binding first.')
        outcome = await verify(profile.agent, profile.principal).catch(() => unavailable)
        const { declaration, endorsement, agentDid, principalDid } = outcome
        if (declaration !== 'present' || endorsement !== 'verified' || !plcDid(agentDid) || !identifier(principalDid)) return page(outcome)
        profile.activeStep = 'runtime'
        if (url.pathname === '/challenge/new') {
          profile.challenge = {
            agentDid, principalDid, label: randomBytes(3).toString('hex'),
            word: 'cedar-' + randomBytes(6).toString('hex'),
          }
        } else if (profile.challenge?.agentDid === agentDid && profile.challenge?.principalDid === principalDid) {
          profile.challenge.result = fields.get('answer')?.trim().toLowerCase() === profile.challenge.word ? 'matched' : 'wrong'
        }
        return page(outcome)
      }
      if (existing) {
        const handle = fields.get('handle')?.trim().toLowerCase() ?? ''
        const target = fields.get('customHandle')?.trim() ?? ''
        const owner = fields.get('principal')?.trim() ?? ''
        const signup = handle.endsWith('.crate.social') ? handle : handle + '.crate.social'
        const candidate = signupHandle.test(signup) ? signup : target
        const existingAgent = identifier(candidate) ? candidate : ''
        const existingOwner = identifier(owner) ? owner : ''
        const samePair = profile.agent === existingAgent && profile.principal === existingOwner
        Object.assign(profile, {
          plan: { handle, principal: existingOwner, customHandle: target },
          agent: existingAgent, principal: existingOwner, activeStep: 'binding',
          attempted: samePair && profile.attempted, provisioned: samePair && profile.provisioned,
        })
        return page(profile.attempted ? await verify(existingAgent, existingOwner).catch(() => unavailable) : unavailable)
      }
      if (choosingDomain) {
        const target = fields.get('target')?.trim().toLowerCase()
        if (!profile.attempted || !target || !identifier(target) || !customHandlePattern.test(target)) return res.writeHead(400).end('Enter a valid custom handle.')
        outcome = await verify(profile.agent, profile.principal).catch(() => unavailable)
        if (outcome.declaration !== 'present' || outcome.endorsement !== 'verified') return page(outcome)
        Object.assign(profile, { customHandle: target, activeStep: 'custom-domain' })
        return page(outcome)
      }
      if (planning) {
        const currentPlan = await prepareEnrollment({
          handle: fields.get('handle') ?? '', principal: fields.get('principal') ?? '',
          customHandle: fields.get('customHandle') ?? '',
        }, check)
        agent = currentPlan.status === 'available' ? currentPlan.handle : ''
        principal = currentPlan.principal
        Object.assign(profile, { plan: currentPlan, agent, principal, attempted: false, provisioned: false, activeStep: undefined, customHandle: undefined, challenge: undefined })
        if (currentPlan.status === 'available') {
          const state = issueState(handoffs, { handle: agent, principal, plan: currentPlan, profileId: profile.id })
          const handoff = new URL(currentPlan.signInUrl)
          handoff.searchParams.set('returnPort', String(app.address().port))
          handoff.searchParams.set('state', state)
          currentPlan.signInUrl = handoff.href
        }
      } else {
        agent = fields.get('agent')
        principal = fields.get('principal')
        if (!identifier(agent) || !identifier(principal)) return res.writeHead(400).end()
        outcome = await verify(agent, principal).catch(() => unavailable)
        if (profile.agent !== agent || profile.principal !== principal) profile.activeStep = undefined
        Object.assign(profile, { agent, principal, attempted: true })
        if (continuing) {
          const matches = outcome.agentDid === fields.get('agentDid') && outcome.principalDid === fields.get('principalDid')
          if (!canContinue(outcome) || !matches) {
            return res.writeHead(409, { 'Content-Type': 'text/plain; charset=utf-8' })
              .end('Binding evidence changed. Return to the setup page and check the binding again.')
          }
          try {
            const state = issueState(bindingReturns, { agent: outcome.agentDid, principal: outcome.principalDid, plan: profile.plan, profileId: profile.id })
            const helperOrigin = await launcher.open(outcome.agentDid, outcome.principalDid, origin + '/binding-complete?state=' + state)
            return res.writeHead(303, { Location: helperOrigin + '/' }).end()
          } catch {
            return res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' })
              .end('Could not open the bundled binding flow. Check that the skill’s locked dependencies are installed and no other binding session is open.')
          }
        }
      }
    }
    return page(outcome)
  })
  app.once('close', () => launcher.close())
  app.requestTimeout = 20000
  await new Promise((done, reject) => {
    app.once('error', reject)
    app.listen(port, '127.0.0.1', done)
  })
  origin = `http://127.0.0.1:${app.address().port}`
  return { app, origin }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    port: { type: 'string' }, 'new-agent': { type: 'string' },
    principal: { type: 'string' }, 'custom-handle': { type: 'string' }, 'check-plan': { type: 'boolean' }, 'check-binding': { type: 'boolean' },
  } })
  const port = Number(values.port ?? 0)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port')
  const plan = { handle: values['new-agent'], principal: values.principal, customHandle: values['custom-handle'] }
  if (values['check-binding'] && (positionals.length !== 2 || values['check-plan'])) {
    throw new Error('Usage: node scripts/setup.mjs --check-binding <agent> <owner>')
  }
  if (!values['check-binding'] && positionals.length) throw new Error('Unexpected positional arguments')
  if (values['check-binding']) {
    const result = await verifyBinding(...positionals)
    console.log(JSON.stringify(result))
    if (result.declaration === 'unavailable' || result.endorsement === 'unavailable') process.exitCode = 2
    else if (result.declaration !== 'present' || result.endorsement !== 'verified') process.exitCode = 1
  } else if (values['check-plan']) {
    const result = await prepareEnrollment(plan)
    console.log(JSON.stringify(result))
    if (result.status !== 'available') process.exitCode = 1
  } else {
    const { app, origin } = await start({ port, plan })
    console.log(origin)
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close())
  }
}
