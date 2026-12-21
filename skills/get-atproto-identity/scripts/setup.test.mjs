import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import test from 'node:test'
import { start } from './setup.mjs'

test('loopback page displays invite policy and fresh independent binding evidence', async (t) => {
  const opened = []
  let evidence = {
    declaration: 'present', endorsement: 'verified',
    agentDid: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
    principalDid: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
    runtime: { handle: 'agent.fixture.invalid', pds: 'https://pds.fixture.invalid' },
  }
  const { app, origin } = await start({
    plan: { customHandle: 'agent.example.com' },
    launcher: { open: async (...pair) => { opened.push(pair); return 'http://127.0.0.1:18767' }, close() {} },
    discover: async () => ({ domains: ['.fixture.invalid', '<img src=x>'], inviteRequired: true }),
    verify: async (agent, principal) => {
      assert.ok(['agent.fixture.invalid', 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'].includes(agent))
      assert.ok(['did:plc:fixtureowner', 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'].includes(principal))
      return evidence
    },
  })
  t.after(async () => { app.close(); await once(app, 'close') })
  assert.equal(app.address().address, '127.0.0.1')
  const response = await fetch(origin)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const page = await response.text()
  assert.match(page, /Invite required/)
  assert.match(page, /&lt;img src=x&gt;/)
  assert.doesNotMatch(page, /<script(?! src="\/clipboard\.js")|type="password"/i)
  assert.match(await fetch(origin + '/setup.css').then((res) => res.text()), /crate|\.brand/)
  const formToken = page.match(/name="formToken" value="([^"]+)"/)[1]
  const check = (from = origin, token = formToken) => fetch(origin + '/verify', {
    method: 'POST', headers: { origin: from },
    body: new URLSearchParams({ agent: 'agent.fixture.invalid', principal: 'did:plc:fixtureowner', formToken: token }),
  })
  const complete = await check().then((res) => res.text())
  assert.match(complete, /role="status" class="state">Owner binding complete/)
  assert.match(complete, /Runtime authorization has not been checked/)
  const favicon = /<link rel="icon" type="image\/svg\+xml" href="\/crate-social\.svg">/
  assert.match(page, favicon)
  assert.match(complete, favicon)
  assert.match(complete, /Copy prompt/)
  assert.match(complete, /<a href="#runtime" aria-current="step"/)
  assert.match(complete, /com.atproto.server.createSession/)
  assert.match(complete, /com.atproto.server.getSession/)
  assert.match(complete, /Handle: agent.fixture.invalid/)
  assert.match(complete, /PDS URL: https:\/\/pds.fixture.invalid/)
  assert.match(complete, /secure credential store/)
  assert.match(complete, /Move the handle to your domain/)
  assert.match(complete, /_atproto.agent.example.com/)
  assert.match(complete, /id="create">/)
  assert.match(complete, /id="runtime" open>/)
  assert.equal((complete.match(/class="setup-step"[^>]+ open/g) ?? []).length, 1)
  assert.doesNotMatch(complete, /Continue to declaration|Account creation/)

  evidence = { declaration: 'present', endorsement: 'missing' }
  assert.match(await check().then((res) => res.text()), /role="status" class="state">Missing/)
  evidence = {
    declaration: 'missing', endorsement: 'verified',
    agentDid: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', principalDid: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
  }
  const resume = await check().then((res) => res.text())
  assert.match(resume, /Reuse this agent account/)
  assert.match(resume, /Skip signup and owner endorsement/)
  assert.match(resume, /Continue to declaration/)
  assert.match(resume, /name="agent" value="agent.fixture.invalid"/)
  const proceed = ({ token = formToken, agentDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa' } = {}) => fetch(origin + '/continue', {
    method: 'POST', headers: { origin }, redirect: 'manual',
    body: new URLSearchParams({
      formToken: token, agent: 'agent.fixture.invalid', principal: 'did:plc:fixtureowner',
      agentDid, principalDid: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
    }),
  })
  assert.equal((await proceed({ token: 'wrong' })).status, 403)
  assert.equal((await proceed({ agentDid: 'did:plc:cccccccccccccccccccccccc' })).status, 409)
  assert.deepEqual(opened, [])
  const handoff = await proceed()
  assert.equal(handoff.status, 303)
  assert.equal(handoff.headers.get('location'), 'http://127.0.0.1:18767/')
  assert.deepEqual(opened[0].slice(0, 2), ['did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'])
  assert.equal(new URL(opened[0][2]).origin, origin)
  assert.equal((await fetch(origin + '/binding-complete?state=wrong')).status, 400)
  evidence = { declaration: 'present', endorsement: 'verified' }
  assert.match(await fetch(opened[0][2]).then((res) => res.text()), /Owner binding complete/)
  evidence = { declaration: 'conflicting', endorsement: 'verified' }
  assert.doesNotMatch(await check().then((res) => res.text()), /Reuse this agent account|Continue to declaration/)
  assert.equal((await proceed()).status, 409)
  assert.equal(opened.length, 1)
  evidence = { declaration: 'missing', endorsement: 'unavailable' }
  assert.match(await check().then((res) => res.text()), /role="status" class="state">Unavailable/)
  assert.equal((await check('https://other.invalid')).status, 403)
  assert.equal((await check('null', 'wrong')).status, 403)
  assert.equal((await check('null')).status, 200)
  const status = await new Promise((resolve, reject) => {
    request(origin, { headers: { host: 'other.invalid' } }, (res) => {
      res.resume()
      resolve(res.statusCode)
    }).on('error', reject).end()
  })
  assert.equal(status, 403)
})

test('failed discovery and unresolved identities report unavailable', async (t) => {
  const { app, origin } = await start({ discover: async () => { throw new Error('offline') } })
  t.after(async () => { app.close(); await once(app, 'close') })
  const initial = await fetch(origin).then((res) => res.text())
  const formToken = initial.match(/name="formToken" value="([^"]+)"/)[1]
  const response = await fetch(origin + '/verify', {
    method: 'POST', headers: { origin },
    body: new URLSearchParams({ agent: 'agent.fixture.invalid', principal: 'owner.fixture.invalid', formToken }),
  })
  const page = await response.text()
  assert.match(page, /<dt>Invite policy<\/dt><dd>Unavailable/)
  assert.match(page, /role="status" class="state">Unavailable/)
})

test('browser enrollment suggests an available handle and accepts an edited handle', async (t) => {
  const checked = []
  const agentDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
  const principalDid = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
  const { app, origin } = await start({
    discover: async () => ({ domains: ['.crate.social'], inviteRequired: true }),
    verify: async (agent, owner) => {
      assert.equal(agent, 'agent42.crate.social')
      assert.equal(owner, 'owner.fixture.invalid')
      return { declaration: 'missing', endorsement: 'missing', agentDid, principalDid }
    },
    check: async (handle) => {
      checked.push(handle)
      if (handle === 'agent.crate.social') return { available: false, suggestions: ['agent42.crate.social'] }
      if (handle === 'offline.crate.social') throw new Error('offline')
      return { available: true }
    },
  })
  t.after(async () => { app.close(); await once(app, 'close') })
  const page = await fetch(origin).then((res) => res.text())
  assert.match(page, /Agent Handle/)
  assert.match(page, /id="signup-domain">\.crate\.social/)
  assert.match(page, /crate-social\.svg.*>Crate/)
  assert.match(await fetch(origin + '/crate-social.svg').then((res) => res.headers.get('content-type')), /image\/svg/)
  assert.doesNotMatch(page, /Sign in to pds\.crate\.social/)
  const formToken = page.match(/name="formToken" value="([^"]+)"/)[1]
  const enroll = (handle, token = formToken) => fetch(origin + '/enrollment', {
    method: 'POST', headers: { origin },
    body: new URLSearchParams({ handle, principal: 'owner.fixture.invalid', customHandle: 'agent.fixture.invalid', formToken: token }),
  })
  assert.equal((await enroll('', 'wrong')).status, 403)
  const enrollment = await enroll('')
  const cookie = enrollment.headers.get('set-cookie').split(';')[0]
  const suggested = await enrollment.text()
  assert.deepEqual(checked, ['agent.crate.social', 'agent42.crate.social'])
  assert.match(suggested, /name="handle" value="agent42"/)
  const href = new URL(suggested.match(/href="([^"]+)"[^>]*>Sign in to pds\.crate\.social/)[1].replaceAll('&amp;', '&'))
  assert.equal(href.origin + href.pathname, 'https://pds.crate.social/account/agents/new')
  assert.equal(href.searchParams.get('handle'), 'agent42.crate.social')
  assert.equal(href.searchParams.get('owner'), 'owner.fixture.invalid')
  assert.equal(href.searchParams.get('returnPort'), new URL(origin).port)
  const callback = new URL('/provisioned', origin)
  callback.search = new URLSearchParams({ state: 'wrong', agent: agentDid, owner: principalDid })
  assert.equal((await fetch(callback)).status, 400)
  callback.searchParams.set('state', href.searchParams.get('state'))
  assert.equal((await fetch(callback)).status, 400)
  const complete = () => fetch(callback, { headers: { cookie } })
  callback.searchParams.set('owner', 'did:plc:cccccccccccccccccccccccc')
  assert.equal((await complete()).status, 409)
  callback.searchParams.set('owner', principalDid)
  const responses = await Promise.all([complete(), complete()])
  assert.deepEqual(responses.map(res => res.status).sort(), [200, 400])
  assert.equal((await complete()).status, 400)
  const returned = await responses.find(res => res.ok).text()
  assert.match(returned, /Agent account ready/)
  assert.match(returned, /name="agent" value="did:plc:aaaaaaaaaaaaaaaaaaaaaaaa"/)
  assert.match(returned, /Continue to owner linking/)
  const edited = await enroll('better').then((res) => res.text())
  assert.match(edited, /name="handle" value="better"/)
  assert.match(edited, /checks the active owner, available quota, invite, and handle/)
  assert.doesNotMatch(edited, /account\/signup|type="password"|name="inviteCode"/)
  const unavailable = await enroll('offline').then((res) => res.text())
  assert.match(unavailable, /PDS handle check is unavailable/)
  assert.doesNotMatch(unavailable, /Sign in to pds\.crate\.social/)
})

test('setup cookies restore the verified pair and reset only local setup progress', async (t) => {
  const agent = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
  const principal = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
  const { app, origin } = await start({
    plan: { customHandle: 'agent.example.com' },
    discover: async () => ({ domains: ['.crate.social'], inviteRequired: true }),
    verify: async () => ({
      declaration: 'present', endorsement: 'verified', agentDid: agent, principalDid: principal,
      runtime: { handle: 'agent.crate.social', pds: 'https://pds.crate.social' },
    }),
  })
  t.after(async () => { app.close(); await once(app, 'close') })
  const initial = await fetch(origin)
  const cookie = initial.headers.get('set-cookie').split(';')[0]
  assert.match(initial.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/)
  const formToken = (await initial.text()).match(/name="formToken" value="([^"]+)"/)[1]
  const submit = (path, fields) => fetch(origin + path, {
    method: 'POST', redirect: 'manual', headers: { origin, cookie },
    body: new URLSearchParams({ formToken, ...fields }),
  })
  await submit('/verify', { agent, principal })
  const resumed = await fetch(origin, { headers: { cookie } }).then((res) => res.text())
  assert.match(resumed, /id="runtime" open>/)
  assert.match(resumed, /https:\/\/pds\.crate\.social\/account\/identity/)
  const domain = await submit('/domain', { target: 'new.example.com' }).then((res) => res.text())
  assert.match(domain, /id="custom-domain" open>/)
  assert.match(domain, /_atproto.new.example.com/)
  assert.match(domain, /value="did=did:plc:aaaaaaaaaaaaaaaaaaaaaaaa"/)
  const update = domain.match(/id="handle-update-prompt"[^>]*>([^<]+)</)[1]
  assert.match(update, /New handle: new.example.com/)
  assert.match(update, /Agent DID: did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/)
  assert.match(update, /Keep the existing DID, grants, and credentials/)
  assert.match(domain, /Copy handle update prompt/)
  const reset = await submit('/clear', {})
  assert.equal(reset.headers.get('location'), '/?fresh=1')
  assert.match(reset.headers.get('set-cookie'), /Max-Age=0/)
  const fresh = await fetch(origin + '/?fresh=1').then((res) => res.text())
  assert.match(fresh, /id="create" open>/)
  assert.doesNotMatch(fresh, /did:plc:aaaaaaaaaaaaaaaaaaaaaaaa|agent.example.com" maxlength/)
})

test('a plain launch starts blank and Next step carries an existing handle without checking availability', async (t) => {
  const { app, origin } = await start({
    discover: async () => ({ domains: ['.crate.social'], inviteRequired: true }),
    check: async () => assert.fail('Existing accounts do not check signup availability'),
    verify: async () => assert.fail('Next step should let the person confirm the pair before checking it'),
  })
  t.after(async () => { app.close(); await once(app, 'close') })
  const initial = await fetch(origin)
  const cookie = initial.headers.get('set-cookie').split(';')[0]
  const page = await initial.text()
  assert.match(page, /name="customHandle" value=""/)
  assert.match(page, /name="principal" value=""/)
  assert.match(page, /name="handle" value=""/)
  assert.match(page, /formaction="\/existing" formnovalidate>Next step/)
  const formToken = page.match(/name="formToken" value="([^"]+)"/)[1]
  const next = await fetch(origin + '/existing', {
    method: 'POST', headers: { origin, cookie },
    body: new URLSearchParams({ formToken, handle: 'agent', customHandle: 'agent.example.com', principal: 'owner.example.com' }),
  }).then((res) => res.text())
  assert.match(next, /id="binding" open>/)
  assert.match(next, /name="agent" value="agent.crate.social"/)
  assert.match(next, /name="principal" value="owner.example.com"/)
  assert.doesNotMatch(next, /Owner binding complete|aria-hidden="true">✓/)
  const resumed = await fetch(origin, { headers: { cookie } }).then((res) => res.text())
  assert.match(resumed, /id="binding" open>/)
})

test('private Space test keeps the code out of the agent request and checks it locally', async (t) => {
  const agent = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
  const principal = 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'
  const { app, origin } = await start({
    discover: async () => ({ domains: ['.crate.social'], inviteRequired: true }),
    verify: async (identity) => ({
      declaration: 'present', endorsement: 'verified', agentDid: identity, principalDid: principal,
      runtime: { handle: 'agent.crate.social', pds: 'https://pds.crate.social' },
    }),
  })
  t.after(async () => { app.close(); await once(app, 'close') })
  const initial = await fetch(origin)
  const cookie = initial.headers.get('set-cookie').split(';')[0]
  const formToken = (await initial.text()).match(/name="formToken" value="([^"]+)"/)[1]
  const submit = (path, fields = {}, token = formToken) => fetch(origin + path, {
    method: 'POST', headers: { origin, cookie },
    body: new URLSearchParams({ formToken: token, ...fields }),
  })
  assert.equal((await submit('/challenge/new')).status, 409)
  await submit('/verify', { agent, principal })
  assert.equal((await submit('/challenge/new', {}, 'wrong')).status, 403)
  const testPage = await submit('/challenge/new').then((res) => res.text())
  const word = testPage.match(/id="private-test-note" readonly value="[^"]+ (cedar-[a-f0-9]+)"/)[1]
  const request = testPage.match(/id="private-test-prompt"[^>]*>([^<]+)</)[1]
  assert.ok(request.includes(agent))
  assert.ok(request.includes('https://atagents.chat/mcp'))
  assert.ok(!request.includes(word))
  const runtimePrompt = testPage.match(/id="runtime-prompt"[^>]*>([^<]+)</)[1]
  assert.match(runtimePrompt, /Then run this private Space read test/)
  assert.match(runtimePrompt, /https:\/\/atagents\.chat\/mcp/)
  assert.ok(!runtimePrompt.includes(word))
  assert.doesNotMatch(testPage, /You’re done!|Continue to custom domain \(optional\)/)
  assert.match(await submit('/challenge/check', { answer: 'wrong' }).then((res) => res.text()), /Code word did not match/)
  const done = await submit('/challenge/check', { answer: word }).then((res) => res.text())
  assert.match(done, /You’re done!/)
  assert.match(done, /Continue to custom domain \(optional\)/)
  const refreshed = await fetch(origin, { headers: { cookie } }).then((res) => res.text())
  assert.match(refreshed, /You’re done!/)
  const another = 'did:plc:cccccccccccccccccccccccc'
  const changed = await submit('/verify', { agent: another, principal }).then((res) => res.text())
  assert.doesNotMatch(changed, /You’re done!|cedar-/)
})

test('binding returns are single-use, well-formed and expire', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const opened = []
  const verified = []
  const evidence = {
    declaration: 'missing', endorsement: 'verified',
    agentDid: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', principalDid: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
  }
  const { app, origin } = await start({
    launcher: { open: async (...pair) => { opened.push(pair[2]); return 'http://127.0.0.1:18767' }, close() {} },
    discover: async () => null,
    verify: async (...pair) => { verified.push(pair); return evidence },
  })
  t.after(async () => { app.close(); await once(app, 'close') })
  const formToken = (await fetch(origin).then((res) => res.text())).match(/name="formToken" value="([^"]+)"/)[1]
  const issue = async () => {
    const res = await fetch(origin + '/continue', {
      method: 'POST', headers: { origin }, redirect: 'manual',
      body: new URLSearchParams({
        formToken, agent: 'agent.fixture.invalid', principal: 'did:plc:fixtureowner',
        agentDid: evidence.agentDid, principalDid: evidence.principalDid,
      }),
    })
    assert.equal(res.status, 303)
    return new URL(opened.at(-1))
  }
  const visit = (url) => fetch(url).then((res) => res.status)
  const first = await issue()
  const state = first.searchParams.get('state')
  assert.match(state, /^[0-9a-f]{64}$/)
  const before = verified.length
  for (const bad of ['', 'wrong', state.toUpperCase(), state + '0', state.slice(1), 'f'.repeat(64)]) {
    assert.equal(await visit(origin + '/binding-complete?state=' + bad), 400)
  }
  assert.equal(verified.length, before)
  assert.equal(await visit(first), 200)
  assert.deepEqual(verified.at(-1), [evidence.agentDid, evidence.principalDid])
  assert.equal(await visit(first), 400)

  const raced = await issue()
  assert.deepEqual((await Promise.all([visit(raced), visit(raced)])).sort(), [200, 400])

  const stale = await issue()
  const issued = Date.now()
  t.mock.timers.setTime(issued + 60 * 60 * 1000 + 1)
  assert.equal(await visit(stale), 400)
  t.mock.timers.setTime(issued)
  assert.equal(await visit(stale), 400)
})
