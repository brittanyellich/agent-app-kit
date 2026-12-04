import { lookup, Resolver } from 'node:dns/promises'
import { isIP } from 'node:net'
import { isDeepStrictEqual } from 'node:util'
import { def, getAndParseRecord, MemoryBlockstore, MST, readCarWithRoot, verifyProofs } from '@atproto/repo'
import ipaddr from 'ipaddr.js'
import { Agent, fetch } from 'undici'

const collection = 'link.ident.endorsement'
const unavailable = { declaration: 'unavailable', endorsement: 'unavailable' }
const handlePattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const validDid = (did) => typeof did === 'string' && (
  /^did:plc:[a-z2-7]{24}$/.test(did) ||
  /^did:web:[a-z0-9.-]+(?::[a-zA-Z0-9._-]+)*$/.test(did)
)

class VerificationError extends Error {
  constructor(reason) {
    super(reason)
    this.reason = reason
  }
}

function failureReason(error, fallback) {
  for (let cause = error, depth = 0; cause && depth < 4; cause = cause.cause, depth++) {
    if (cause instanceof VerificationError) return cause.reason
    if (cause instanceof AggregateError && cause.errors.some((item) => item instanceof VerificationError && item.reason === 'network_address_blocked')) return 'network_address_blocked'
  }
  return fallback
}

function publicUrl(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      isIP(url.hostname) || !handlePattern.test(url.hostname) ||
      /(?:^|\.)(localhost|local|internal|home|lan|test|invalid|example|onion)$/i.test(url.hostname)) {
    throw new VerificationError('unsafe_public_url')
  }
  return url
}

// Check the addresses returned to the actual socket connector.
const dispatcher = new Agent({ connect: {
  lookup(host, options, callback) {
    lookup(host, { all: true, family: options.family || 0 }).then((addresses) => {
      if (!addresses.length || addresses.some(({ address }) => ipaddr.process(address).range() !== 'unicast')) {
        throw new VerificationError('network_address_blocked')
      }
      return addresses
    }).then(
      (addresses) => options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family),
      (error) => callback(error),
    )
  },
} })

async function read(value, format = 'json') {
  const response = await fetch(publicUrl(value), {
    dispatcher, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(3500),
  })
  if (!response.ok) {
    await response.body?.cancel()
    const error = new Error('Public lookup failed')
    error.status = response.status
    throw error
  }
  const limit = format === 'car' ? 512 * 1024 : 64 * 1024
  const chunks = []
  let length = 0
  for await (const chunk of response.body) {
    length += chunk.length
    if (length > limit) throw new Error('Public response exceeded byte budget')
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  if (format === 'car') return bytes
  return format === 'text' ? bytes.toString('utf8') : JSON.parse(bytes.toString('utf8'))
}

const dns = new Resolver({ timeout: 1200, tries: 1 })

async function resolveHandle(handle, transport) {
  if (handle.length > 253 || !handlePattern.test(handle)) throw new VerificationError('invalid_identifier')
  const results = await Promise.allSettled([
    transport.txt('_atproto.' + publicUrl('https://' + handle).hostname),
    transport.read('https://' + handle + '/.well-known/atproto-did', 'text'),
  ])
  const [txt, https] = results
  const values = txt.status === 'fulfilled'
    ? txt.value.map((parts) => parts.join('')).filter((line) => line.startsWith('did=')).map((line) => line.slice(4))
    : []
  if (https.status === 'fulfilled') values.push(https.value.trim())
  if (values.some((did) => !validDid(did) || did !== values[0])) {
    throw new VerificationError('handle_resolution_conflict')
  }
  if (values.length) return values[0]
  const fallback = new URL('https://pds.crate.social/xrpc/com.atproto.identity.resolveHandle')
  fallback.searchParams.set('handle', handle)
  try {
    const result = await transport.read(fallback)
    if (validDid(result?.did)) return result.did
  } catch (error) {
    throw new VerificationError(failureReason(error, failureReason(https.reason, 'handle_resolution_unavailable')))
  }
  throw new VerificationError('handle_resolution_unavailable')
}

function didDocumentUrl(did) {
  if (did.startsWith('did:plc:')) return 'https://plc.directory/' + did
  const [host, ...path] = did.slice('did:web:'.length).split(':')
  if (path.some((part) => part === '.' || part === '..')) throw new Error('Invalid DID path')
  return 'https://' + host + (path.length ? '/' + path.join('/') : '/.well-known') + '/did.json'
}

async function identity(input, transport) {
  if (typeof input !== 'string') throw new VerificationError('invalid_identifier')
  const handle = validDid(input) ? null : input.toLowerCase()
  const did = handle === null ? input : await resolveHandle(handle, transport)
  const doc = await Promise.resolve().then(() => transport.read(didDocumentUrl(did))).catch((error) => {
    throw new VerificationError(failureReason(error, 'did_document_unavailable'))
  })
  if (doc?.id !== did || (doc.alsoKnownAs !== undefined && !Array.isArray(doc.alsoKnownAs)) ||
      (handle && !doc.alsoKnownAs?.includes('at://' + handle))) throw new VerificationError('did_document_mismatch')
  return doc
}

function principalRepo(doc) {
  const select = (entries, fragment) => {
    const matches = entries.filter(({ id }) => id === fragment || id === doc.id + fragment)
    if (matches.length !== 1) throw new Error('Ambiguous DID document')
    return matches[0]
  }
  const key = select(doc.verificationMethod, '#atproto')
  const service = select(doc.service, '#atproto_pds')
  if (key.type !== 'Multikey' || key.controller !== doc.id ||
      !/^z[1-9A-HJ-NP-Za-km-z]+$/.test(key.publicKeyMultibase) ||
      service.type !== 'AtprotoPersonalDataServer') throw new Error('Invalid repo authority')
  const pds = publicUrl(service.serviceEndpoint)
  if (pds.pathname !== '/' || pds.search) throw new Error('Expected PDS origin')
  return { pds, key: 'did:key:' + key.publicKeyMultibase }
}

async function endorsement(doc, agent, transport) {
  const { pds, key } = principalRepo(doc)
  const xrpc = (method, params, format) => {
    const url = new URL('/xrpc/' + method, pds)
    url.search = new URLSearchParams(params)
    return transport.read(url, format)
  }
  const latest = () => xrpc('com.atproto.sync.getLatestCommit', { did: doc.id })
  const before = await latest()
  let proof
  try {
    proof = await xrpc('com.atproto.sync.getRecord', { did: doc.id, collection, rkey: agent }, 'car')
  } catch (error) {
    if (error.status !== 400 && error.status !== 404) throw error
    // A small current repository can also prove absence with its signed MST.
    proof = await xrpc('com.atproto.sync.getRepo', { did: doc.id }, 'car')
  }
  const { root, blocks } = await readCarWithRoot(proof)
  if (root.toString() !== before.cid) throw new Error('Proof is not for the current head')
  const store = new MemoryBlockstore(blocks)
  const commit = await store.readObj(root, def.commit)
  const cid = await MST.load(store, commit.data).get(collection + '/' + agent)
  const { verified } = await verifyProofs(proof, [{ collection, rkey: agent, cid }], doc.id, key)
  if (verified.length !== 1 || root.toString() !== (await latest()).cid) throw new Error('Invalid or stale proof')
  if (!cid) return 'missing'
  const { record } = await getAndParseRecord(blocks, cid)
  if (record.$type !== collection || record.agent !== agent) throw new Error('Endorsement mismatch')
  return 'verified'
}

export async function verifyBinding(agentInput, principalInput, transport = { read, txt: (host) => dns.resolveTxt(host) }) {
  try {
    const resolvePair = () => Promise.all([
      identity(agentInput, transport), identity(principalInput, transport),
    ])
    const [agent, principal] = await resolvePair()
    if (agent.id === principal.id) return { ...unavailable, reason: 'same_identity' }
    const declarations = (agent.alsoKnownAs ?? []).filter(
      (alias) => typeof alias === 'string' && alias.startsWith('https://ident.link/agent-of/'),
    )
    let declaration = 'missing'
    if (declarations.length > 0) {
      declaration = declarations.length === 1 && declarations[0] === 'https://ident.link/agent-of/' + principal.id
        ? 'present' : 'conflicting'
    }
    let reason
    const proof = await endorsement(principal, agent.id, transport).catch((error) => {
      reason = failureReason(error, 'endorsement_proof_unavailable')
      return 'unavailable'
    })
    if (!isDeepStrictEqual([agent, principal], await resolvePair())) return { ...unavailable, reason: 'identity_changed' }
    let runtime
    if (declaration === 'present' && proof === 'verified') {
      const handles = (agent.alsoKnownAs ?? []).filter((alias) => typeof alias === 'string' && alias.startsWith('at://'))
      const claimedHandle = handles.length === 1 ? handles[0].slice(5) : undefined
      const handle = handlePattern.test(claimedHandle ?? '') ? claimedHandle : undefined
      const services = Array.isArray(agent.service) ? agent.service : []
      const service = services.filter((entry) =>
        (entry?.id === '#atproto_pds' || entry?.id === agent.id + '#atproto_pds') && entry?.type === 'AtprotoPersonalDataServer')
      let pds
      try {
        const url = service.length === 1 && publicUrl(service[0].serviceEndpoint)
        if (url && url.pathname === '/' && !url.search) pds = url.origin
      } catch { /* Optional metadata should not invalidate binding. */ }
      runtime = { handle, pds }
    }
    return {
      declaration, endorsement: proof,
      agentDid: agent.id, principalDid: principal.id, ...(runtime && { runtime }), ...(reason && { reason }),
    }
  } catch (error) {
    return { ...unavailable, reason: failureReason(error, 'identity_lookup_unavailable') }
  }
}
