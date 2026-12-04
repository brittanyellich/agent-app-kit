import assert from 'node:assert/strict'
import test from 'node:test'
import { Secp256k1Keypair } from '@atproto/crypto'
import { blocksToCarFile, MemoryBlockstore, Repo } from '@atproto/repo'
import { verifyBinding } from './verifier.mjs'

const agent = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
const principal = 'did:web:owner.fixture.invalid'
const handle = 'agent.fixture.dev'
const collection = 'link.ident.endorsement'
const key = await Secp256k1Keypair.create()

async function fixture({ record = true, declares = true, conflicting, tampered, offline, stale, wrongKey, changed, fallback } = {}) {
  const storage = new MemoryBlockstore()
  const commit = await Repo.formatInitCommit(storage, principal, key, record ? [{
    action: 'create', collection, rkey: agent, record: { $type: collection, agent },
  }] : [])
  const car = await blocksToCarFile(commit.cid, commit.newBlocks)
  if (tampered) car[car.length - 1] ^= 1
  const authority = wrongKey ? await Secp256k1Keypair.create() : key
  let reads = 0
  return {
    txt: async (name) => {
      assert.equal(name, '_atproto.' + handle)
      return [['did=' + agent]]
    },
    read: async (value) => {
      const url = new URL(value)
      if (url.pathname === '/.well-known/atproto-did') return agent
      if (url.origin === 'https://plc.directory') return {
        id: agent, alsoKnownAs: ['at://' + handle, ...(declares ? ['https://ident.link/agent-of/' + (conflicting ? 'did:web:other.fixture.invalid' : principal)] : [])],
      }
      if (url.href === 'https://owner.fixture.invalid/.well-known/did.json') return {
        id: principal,
        verificationMethod: [{
          id: principal + '#atproto', controller: principal, type: 'Multikey',
          publicKeyMultibase: authority.did().slice('did:key:'.length),
        }],
        service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: 'https://repo.fixture.dev' }],
        ...(changed && reads > 1 ? { alsoKnownAs: ['at://changed.fixture.invalid'] } : {}),
      }
      assert.equal(url.origin, 'https://repo.fixture.dev')
      assert.equal(url.searchParams.get('did'), principal)
      if (offline) throw new Error('Synthetic outage')
      if (url.pathname.endsWith('.getLatestCommit')) {
        reads += 1
        return { cid: stale && reads > 1 ? 'other' : commit.cid.toString() }
      }
      if (url.pathname.endsWith('.getRecord')) {
        assert.equal(url.searchParams.get('collection'), collection)
        assert.equal(url.searchParams.get('rkey'), agent)
        if (fallback) throw Object.assign(new Error('Record does not exist'), { status: 400 })
        return car
      }
      assert.match(url.pathname, /\.getRepo$/)
      assert.equal(fallback, true)
      return car
    },
  }
}

for (const [label, options, expected] of [
  ['verified', {}, ['present', 'verified']],
  ['signed missing record', { record: false, fallback: true }, ['present', 'missing']],
  ['missing declaration', { declares: false }, ['missing', 'verified']],
  ['conflicting declaration', { conflicting: true }, ['conflicting', 'verified']],
  ['unavailable repo', { offline: true }, ['present', 'unavailable']],
  ['tampered CAR', { tampered: true }, ['present', 'unavailable']],
  ['wrong signing key', { wrongKey: true }, ['present', 'unavailable']],
  ['head changed during request', { stale: true }, ['present', 'unavailable']],
  ['DID document changed during request', { changed: true }, ['unavailable', 'unavailable']],
]) {
  test(label, async () => {
    const result = await verifyBinding(agent, principal, await fixture(options))
    assert.deepEqual(result, {
      declaration: expected[0], endorsement: expected[1],
      ...(expected[0] !== 'unavailable' ? { agentDid: agent, principalDid: principal } : {}),
      ...(label === 'verified' ? { runtime: { handle, pds: undefined } } : {}),
      ...(expected[1] === 'unavailable' ? {
        reason: expected[0] === 'unavailable' ? 'identity_changed' : 'endorsement_proof_unavailable',
      } : {}),
    })
  })
}

test('handles require a stable, reciprocal mapping', async () => {
  const transport = await fixture()
  assert.deepEqual(await verifyBinding(handle, principal, transport), {
    declaration: 'present', endorsement: 'verified', agentDid: agent, principalDid: principal, runtime: { handle, pds: undefined },
  })

  const alias = 'alias.fixture.dev'
  const { read } = transport
  transport.read = (url, format) => new URL(url).hostname === alias ? agent : read(url, format)
  transport.txt = async () => [['did=' + agent]]
  assert.deepEqual(await verifyBinding(alias, principal, transport), {
    declaration: 'unavailable', endorsement: 'unavailable', reason: 'did_document_mismatch',
  })
  transport.txt = async () => [['did=did:plc:bbbbbbbbbbbbbbbbbbbbbbbb']]
  assert.deepEqual(await verifyBinding(handle, principal, transport), {
    declaration: 'unavailable', endorsement: 'unavailable', reason: 'handle_resolution_conflict',
  })
})


test('trusted PDS resolution fallback still requires the exact reverse handle', async () => {
  const transport = await fixture()
  const { read } = transport
  transport.txt = async () => { throw new Error('DNS TXT unavailable') }
  transport.read = async (input, format) => {
    const url = new URL(input)
    if (url.pathname === '/.well-known/atproto-did') throw new Error('HTTPS text unavailable')
    if (url.origin === 'https://pds.crate.social') {
      assert.equal(url.pathname, '/xrpc/com.atproto.identity.resolveHandle')
      return { did: agent }
    }
    return read(input, format)
  }
  assert.equal((await verifyBinding(handle, principal, transport)).endorsement, 'verified')
  const other = await verifyBinding('other.fixture.dev', principal, transport)
  assert.equal(other.reason, 'did_document_mismatch')
})

test('lookup diagnostics omit raw exception messages', async () => {
  const result = await verifyBinding(agent, principal, {
    read: async () => { throw new Error('private transport detail') },
  })
  assert.deepEqual(result, {
    declaration: 'unavailable', endorsement: 'unavailable', reason: 'did_document_unavailable',
  })
})
