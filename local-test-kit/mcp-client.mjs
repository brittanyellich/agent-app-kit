import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';

export function localMcpClient(instance, account) {
  const mcp = new URL(instance.mcp);
  if (mcp.protocol !== 'http:' || mcp.hostname !== '127.0.0.1') {
    throw new Error('Expected the local test kit MCP URL');
  }
  // The callback is captured from a manual loopback redirect. No listener is needed.
  const redirectUrl = 'http://127.0.0.1:44557/callback';
  let authorization;
  let verifier;
  let registration;
  let tokens;
  let state;

  const provider = {
    redirectUrl,
    clientMetadata: { redirect_uris: [redirectUrl], token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'], client_name: 'Agent App Kit local client' },
    state() { state = randomUUID(); return state; },
    clientInformation: () => registration,
    saveClientInformation(value) { registration = value; },
    tokens: () => tokens,
    saveTokens(value) { tokens = value; },
    redirectToAuthorization(url) { authorization = url; },
    saveCodeVerifier(value) { verifier = value; },
    codeVerifier: () => verifier,
  };

  async function connect({ allowConsent = true } = {}) {
    let client = new Client({ name: 'local-at-test-kit-client', version: '1.0.0' });
    let transport = new StreamableHTTPClientTransport(mcp, { authProvider: provider });
    try {
      await client.connect(transport);
      return client;
    } catch (error) {
      await client.close();
      if (!(error instanceof UnauthorizedError) || !authorization || !allowConsent) throw error;
    }
    const authorize = authorization;
    authorization = undefined;
    if (authorize.origin !== mcp.origin) throw new Error('Unexpected authorization origin');
    const page = await fetch(authorize, { redirect: 'error', signal: AbortSignal.timeout(15_000) });
    if (!page.ok) throw new Error(`Local authorization page returned ${page.status}`);
    const attempt = (await page.text()).match(/name="attempt" value="([\w-]+)"/)?.[1];
    if (!attempt) throw new Error('Missing local authorization attempt');
    const approval = await fetch(new URL('/consent', mcp), {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({ attempt, handle: account.handle, password: account.password, decision: 'allow' }),
    });
    if (approval.status !== 303) throw new Error(`Local authorization consent returned ${approval.status}`);
    const callback = new URL(approval.headers.get('location'));
    if (callback.origin + callback.pathname !== redirectUrl || callback.searchParams.get('state') !== state
      || !callback.searchParams.has('code')) throw new Error('Unexpected authorization callback');
    await transport.finishAuth(callback.searchParams.get('code'));
    client = new Client({ name: 'local-at-test-kit-client', version: '1.0.0' });
    transport = new StreamableHTTPClientTransport(mcp, { authProvider: provider });
    await client.connect(transport);
    return client;
  }

  return { connect, tokens: () => tokens, registration: () => registration };
}

async function main() {
  const [descriptor, credentials, role = 'owner', tool, arg = '{}'] = process.argv.slice(2);
  if (!descriptor || !credentials || !['owner', 'member', 'outsider'].includes(role)) {
    throw new Error('Usage: node mcp-client.mjs DESCRIPTOR LEASE_CREDENTIALS [ROLE] [TOOL [JSON_ARGS]]');
  }
  const instance = JSON.parse(await readFile(descriptor, 'utf8'));
  const accounts = JSON.parse(await readFile(credentials, 'utf8'));
  const client = await localMcpClient(instance, accounts[role]).connect();
  try {
    console.log(JSON.stringify(tool ? await client.callTool({ name: tool, arguments: JSON.parse(arg) }) : await client.listTools()));
  } finally {
    await client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
