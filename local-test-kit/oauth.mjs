import { randomBytes } from 'node:crypto';
import express from 'express';
import { InvalidClientMetadataError, InvalidGrantError, InvalidRequestError, InvalidScopeError, InvalidTokenError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { login } from './protocol.mjs';

const random = () => randomBytes(32).toString('base64url');
const now = () => Math.floor(Date.now() / 1000);
export const scope = 'local:tools';
const accessLifetime = 60;
const refreshLifetime = 3600;

function redirectAllowed(uri) {
  const url = new URL(uri);
  return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    && !url.hash && !url.username && !url.password;
}

export function createOAuth(app, instance, resource) {
  const clients = new Map();
  const consents = new Map();
  const codes = new Map();
  const access = new Map();
  const refresh = new Map();

  function validateResource(requested) {
    if (requested && requested.href !== resource.href) {
      throw new InvalidRequestError('The resource must be this instance MCP URL');
    }
  }

  function issue({ clientId, did, handle, pdsAccess, expires, family }) {
    const accessToken = random();
    const refreshToken = random();
    access.set(accessToken, { clientId, did, handle, pdsAccess, family, expires: now() + accessLifetime });
    refresh.set(refreshToken, { clientId, did, handle, pdsAccess, family, expires });
    return { access_token: accessToken, refresh_token: refreshToken, token_type: 'Bearer',
      expires_in: accessLifetime, scope };
  }

  function current(map, token, client) {
    const value = map.get(token);
    if (!value || value.clientId !== client.client_id || now() >= value.expires) {
      throw new InvalidGrantError('Grant expired, revoked or unavailable');
    }
    return value;
  }

  function prune(map) {
    for (const [key, value] of map) {
      if (now() >= value.expires) map.delete(key);
    }
  }

  const pruneTimer = setInterval(() => [consents, codes, access, refresh].forEach(prune), 60_000);
  pruneTimer.unref();

  app.post('/consent', express.urlencoded({ extended: false }), async (req, res) => {
    const { attempt, handle, password, decision } = req.body ?? {};
    const pending = consents.get(attempt);
    if (!pending || now() >= pending.expires) return res.status(400).send('Authorization request expired');
    // Claim before the asynchronous login so parallel submissions cannot issue two codes.
    consents.delete(attempt);
    const { params, clientId } = pending;
    const target = new URL(params.redirectUri);
    if (params.state !== undefined) target.searchParams.set('state', params.state);
    if (decision !== 'allow') {
      target.searchParams.set('error', 'access_denied');
      return res.redirect(303, target.href);
    }
    if (typeof handle !== 'string' || !/^[a-z0-9]+\.vlpds\.test$/.test(handle) || typeof password !== 'string') {
      return res.status(400).send('Enter a disposable local account');
    }
    let session;
    try {
      session = await login(instance, { handle, password });
    } catch {
      return res.status(403).send('Local account login failed. Restart authorization to retry.');
    }
    const code = random();
    codes.set(code, { clientId, params, did: session.did, handle: session.handle, pdsAccess: session.accessJwt, expires: now() + 120 });
    target.searchParams.set('code', code);
    return res.redirect(303, target.href);
  });

  const provider = {
    clientsStore: {
      async getClient(id) { return clients.get(id); },
      async registerClient(client) {
        if (!client.redirect_uris.length || !client.redirect_uris.every(redirectAllowed)) {
          throw new InvalidClientMetadataError('Use HTTP loopback redirect URIs');
        }
        clients.set(client.client_id, client);
        return client;
      },
    },
    async authorize(client, params, res) {
      validateResource(params.resource);
      if (!redirectAllowed(params.redirectUri)) throw new InvalidRequestError('Loopback redirect required');
      if (params.scopes.some(value => value !== scope)) throw new InvalidScopeError('Use local:tools');
      const attempt = random();
      consents.set(attempt, { clientId: client.client_id, params, expires: now() + 300 });
      res.set('Content-Security-Policy', "default-src 'none'; form-action 'self' http://127.0.0.1:* http://localhost:* http://[::1]:*; frame-ancestors 'none'");
      res.type('html').send(`<!doctype html><meta charset="utf-8"><title>Local MCP consent</title>
        <h1>Allow access to local MCP tools</h1>
        <form action="/consent" method="post">
          <input type="hidden" name="attempt" value="${attempt}">
          <p><label>Local handle <input name="handle" required></label></p>
          <p><label>Password <input type="password" name="password" required></label></p>
          <button name="decision" value="allow">Allow</button>
          <button name="decision" value="deny" formnovalidate>Cancel</button>
        </form>`);
    },
    async challengeForAuthorizationCode(client, token) {
      return current(codes, token, client).params.codeChallenge;
    },
    async exchangeAuthorizationCode(client, token, _verifier, redirect, requested) {
      validateResource(requested);
      const grant = current(codes, token, client);
      if (redirect !== grant.params.redirectUri) throw new InvalidGrantError('Redirect URI mismatch');
      codes.delete(token);
      return issue({ ...grant, family: random(), expires: now() + refreshLifetime });
    },
    async exchangeRefreshToken(client, token, scopes, requested) {
      validateResource(requested);
      if (scopes?.some(value => value !== scope)) throw new InvalidScopeError('Use local:tools');
      const grant = current(refresh, token, client);
      refresh.delete(token);
      return issue(grant);
    },
    async verifyAccessToken(token) {
      const grant = access.get(token);
      if (!grant || now() >= grant.expires) throw new InvalidTokenError('Token expired, revoked or unavailable');
      return { token, clientId: grant.clientId, expiresAt: grant.expires, scopes: [scope], resource,
        extra: { did: grant.did, handle: grant.handle } };
    },
    async revokeToken(client, { token }) {
      const grant = access.get(token) ?? refresh.get(token);
      if (!grant || grant.clientId !== client.client_id) return;
      for (const entries of [access, refresh]) {
        for (const [key, value] of entries) {
          if (value.family === grant.family) entries.delete(key);
        }
      }
    },
  };
  return {
    provider,
    pdsAccess(token) {
      const grant = access.get(token);
      if (!grant || now() >= grant.expires) throw new InvalidTokenError('Token expired, revoked or unavailable');
      return grant.pdsAccess;
    },
    expire(token) {
      const grant = access.get(token);
      if (!grant) return false;
      grant.expires = 0;
      return true;
    },
  };
}
