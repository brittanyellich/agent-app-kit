import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { xrpc } from './protocol.mjs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { z } from 'zod';
import { createOAuth, scope } from './oauth.mjs';

const noteCollection = 'app.local.fixture.note';
const noteInput = {
  key: z.string().regex(/^[a-zA-Z0-9_~.:-]{1,128}$/).refine(key => key !== '.' && key !== '..'),
  repo: z.string().optional().describe('If supplied, must be the authenticated account DID.'),
};

function ownedRepo(requested, auth) {
  const { did } = auth.extra;
  if (requested !== undefined && requested !== did) {
    throw new McpError(ErrorCode.InvalidParams, 'Only the authenticated account can be targeted');
  }
  return did;
}

const result = value => ({ content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value });

export function installMcp(app, instance, control) {
  const resource = new URL(instance.mcp);
  const oauth = createOAuth(app, instance, resource);
  app.use(mcpAuthRouter({
    provider: oauth.provider,
    issuerUrl: new URL(resource.origin),
    resourceServerUrl: resource,
    scopesSupported: [scope],
  }));
  app.post('/control/expire', control, (req, res) => {
    return oauth.expire(req.body?.token) ? res.sendStatus(204) : res.sendStatus(404);
  });
  app.all('/mcp', requireBearerAuth({
    verifier: oauth.provider, requiredScopes: [scope], expectedResource: resource,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(resource),
  }), async (req, res) => {
    if (req.method !== 'POST') return res.sendStatus(405);
    if (req.headers.origin && req.headers.origin !== resource.origin) return res.sendStatus(403);
    const server = new McpServer({ name: 'local-at-test-kit', version: '1.0.0' });
    server.registerTool('whoami', { description: 'Returns the authenticated local account.' },
      extra => result(extra.authInfo.extra));
    server.registerTool('echo', { description: 'Echoes fixture text as the authenticated local account.',
      inputSchema: { text: z.string().max(4096) } },
    ({ text }, extra) => result({ text, did: extra.authInfo.extra.did }));
    server.registerTool('save_note', {
      description: 'Creates or updates a disposable public note in your authenticated repo.',
      inputSchema: { ...noteInput, text: z.string().min(1).max(4096) },
    }, async ({ key, repo, text }, { authInfo }) => {
      const owner = ownedRepo(repo, authInfo);
      const saved = await xrpc(instance, 'com.atproto.repo.putRecord', {
        token: oauth.pdsAccess(authInfo.token),
        body: { repo: owner, collection: noteCollection, rkey: key, validate: false,
          record: { $type: noteCollection, text } },
      });
      return result(saved);
    });
    server.registerTool('read_note', {
      description: 'Reads a disposable public note from your authenticated repo.',
      inputSchema: noteInput,
    }, async ({ key, repo }, { authInfo }) => {
      const owner = ownedRepo(repo, authInfo);
      const note = await xrpc(instance, 'com.atproto.repo.getRecord', {
        token: oauth.pdsAccess(authInfo.token),
        query: { repo: owner, collection: noteCollection, rkey: key },
      });
      return result(note);
    });
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    res.once('close', () => { void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
}
