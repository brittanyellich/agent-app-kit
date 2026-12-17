# Connect through MCP

Give the agent a tool named for an action the person understands, such as `save_article(url)`. Its result should identify the saved record and whether it was newly created or already present. Use a separately authorized tool for operations with different consequences, such as deleting a save.

**Offer the same actions through the API and MCP.** An app with an interactive web view needs an API service for the view to call. Give that API and the MCP server the same actions, backed by the same code, so a person and their agent can do the same things and get the same results.

```mermaid
sequenceDiagram
  participant C as Agent client
  participant M as MCP server
  participant I as MCP authorization server
  participant P as atproto PDS
  C->>M: Request protected tool access
  M-->>C: 401 with resource metadata location
  C->>I: Request authorization for MCP resource
  I-->>C: Issue resource-bound token after consent
  C->>M: Call save_article with MCP token
  M->>M: Check audience, scope and actor binding
  M->>P: Write with authorized atproto session
  P-->>M: Record URI and CID
  M-->>C: Return saved item
```

**Client to MCP.** For remote HTTP, publish protected-resource metadata identifying the authorization server. The client discovers that server, uses the authorization code flow with PKCE, and requests access for the MCP resource. Verify the token, audience, expiry and granted permissions on the server. Bind the resulting principal to the intended atproto account. [MCP authorization specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)

**MCP to atproto.** Establish the downstream session through atproto OAuth, with consent for the necessary collection and action. During account linking, bind the OAuth transaction to the signed-in MCP principal. On callback, store the verified atproto DID and session reference against that principal. Resolve the binding server-side for each call and reject a mismatched destination or missing grant. Use the SDK's session and DPoP handling for the PDS request. An MCP access token is intended for the MCP resource. Keep credentials server-side and use the downstream grant associated with the authenticated actor. In a Space, verify the destination, effective membership and allowed operation. [AT Protocol OAuth](https://atproto.com/specs/oauth) · [Shared board rehearsal](access.md)

**Read back the result.** Validate input, check for an existing save, and write under the selected DID. If the write outcome is uncertain, reconcile the original target before retrying. Read the returned record and compare the URL and owner. Test missing consent, a token issued for another audience, and a removed Space member. Each should fail at the corresponding boundary without disclosing private records.

For durable sign-in, keep the original client credential, restart the broker, force an upstream refresh, and read the same record again. Revoke the connector grant and repeat after another restart. Check the browser session separately. A fresh login skips the restore path. Run this first with disposable credentials, then against the provider whose renewal behavior you intend to support.

## Choose OAuth session lifetimes

Ask the builder: **“If someone connects on Friday and their agent runs a task next week, should it work without asking them to sign in again?”** Decide separately how long the browser stays signed in and how long the agent can act after the browser closes. Put those durations, what resets each clock, and how to disconnect on the landing page.

| Connection | Suggested starting policy for a personal app |
| --- | --- |
| Person → web app | Remember the browser for up to 30 days on a trusted device, subject to the downstream grant. Store an opaque session ID in a Secure, HttpOnly cookie and enforce the same expiry server-side. Offer explicit sign-out. |
| Agent client → MCP | Aim for at least a month between consent prompts for ongoing work. One concrete policy is a 30-day inactivity window with a 90-day absolute cap. Successful authorized use can advance the idle deadline; renewal stays within the original cap. Let the person disconnect each agent independently. |
| MCP access token | One hour is a useful starting point when you control the issuer. The client renews with its refresh credential and uses the new token on the next call. Token expiry ordinarily needs no human interaction. |
| App → atproto PDS | The upstream issuer sets token and session lifetimes. Declare refresh support in client metadata, retain the DPoP-bound session and use the SDK to renew. A supported confidential client can qualify for a longer session. Record what the actual provider grants. |

These are kit design defaults. **What you can promise is the period for which every required grant can still renew.** Projects, for example, configures a seven-day browser cap and a 30-day connector cap. Tabhoard illustrates a different policy: short-lived MCP access with a fixed window for renewal. [See the Tabhoard grant walkthrough](public-saves.md#what-the-user-authorizes). [AT Protocol session lifetime](https://atproto.com/specs/oauth#tokens-and-session-lifetime) · [MCP authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)

**Make the policy survive deployment.** Keep encrypted downstream session material and the DPoP key in durable server storage. Persist each grant's actor, resource, scopes, expiry and revocation state. Serialize refresh per session and commit the rotated credentials atomically so overlapping jobs or replicas cannot consume the same refresh token twice. Treat a conditional store write that finds no session (for example a `PUT` answered with 404) as a failed rotation: reject it and don't use the new tokens, rather than recreating the session. Browser sign-out should end that browser session. Provide a separate control for disconnecting the agent and document what happens to any shared downstream session.

**Verify the clocks without waiting a month.** With a disposable account and a controllable clock, advance past access-token expiry, restart, and run the same authorized tool using the original client connection. It should renew silently. Repeat at the idle and absolute deadlines, after upstream revocation, and after the user disconnects. Verify the agent gets a clear reconnect instruction when renewal has ended and that other sessions retain their intended access. Confirm the behavior with each supported client and issuer before advertising a duration.

### Diagnose a scheduled tool returning 401

A successful first call can hide a nonrenewable grant. In a disposable consent flow, check that the token response actually includes a refresh credential for the scheduled client. Discovery can advertise the refresh grant type even when the issuer suppresses issuance for this particular grant. Record only whether a credential was issued, the access-token lifetime, and the HTTP result. Keep credential values out of logs.

Exercise the client-facing issuer separately from the downstream atproto session. With the original client and MCP resource, exchange the refresh credential, persist its rotated replacement, and call the same read tool. Confirm the actor, resource, scopes, and tool list still match the original grant. Run the scheduled client through an expiry boundary as well. A provider-level refresh test alone cannot establish that the client saves the replacement.

On a scheduled read that returns 401, attempt one silent renewal when the client has a refresh credential, then retry that read once. If renewal is unavailable or the grant is expired or revoked, report that the check could not run and invite the person to reconnect for the original permissions. Enabling refresh on the server cannot provide a missing credential to an existing client connection. Keep the last successful check and its reminders intact. Avoid treating the failed check as an empty result or announcing an old deadline as newly verified.

### Under a durable policy, issue a refresh credential or fail

If you promise that an agent can keep working without signing in again, an access-only grant is a broken promise. It works until the first `expires_in`, then drops. On every connector path you support, the token response must include a `refresh_token` and the `expires_in` you chose, such as 3600 for a one-hour access token. At `/authorize`, before issuing a code, check the configuration refresh issuance depends on, such as the signing key and refresh lifetime. If it can't, and the redirect URI has already matched exactly, redirect with an explicit error and an `error_description` that names the reason. If the URI hasn't matched, return the 400 described under [Rejecting a URI safely](#rejecting-a-uri-safely). Use `temporarily_unavailable` or `server_error` for a server-side problem such as missing configuration. `/token` is where issuance is enforced: if it can't return both, it returns an error response, never an access-only token. Never fall back silently to an access-only grant.

Test each way a client can identify itself, and each redirect form, that you support, with a disposable account:

- **DCR:** register, consent, exchange the code, and check that the response has a `refresh_token` and the expected `expires_in`.
- **Client ID metadata documents (CIMD):** repeat with a client identified by its metadata URL.
- **Loopback redirect:** repeat with a native client that uses a `http://127.0.0.1:<port>` redirect URI, through each identification path above that you support.
- **Unsupported paths:** a registration type you don't support, or a missing server setting such as an absent signing key or refresh lifetime, must fail with an explicit error at registration or authorize. It must never issue an access-only token.

**Check the client side after consent.** For example, OpenCode's log (observed with OpenCode 2.3.2, December 2026; formats can change between versions) shows `mcp oauth authorization completed`, with `hasRefreshToken=true`. If your client doesn't log this, check its stored connection for a refresh credential without printing it. Record only that flag, the `expires_in` value and HTTP status codes. Never log, print or paste a token, code, client secret or key, even partly.

**When a connector drops, compare the drop time with `expires_in`.** A drop at about one access-token lifetime after consent suggests renewal failed, though a network, issuer or clock problem can look the same. First check whether a refresh credential was stored, using the flag above. If none was stored, either the grant was access-only or the client didn't keep the credential; the server's grant record tells which. If one was present, check whether the client attempted a refresh and how the server answered. Then look for a failed rotation. The usual causes are:

- a rotated refresh token that wasn't saved;
- a reused refresh token that revoked the grant, if your server revokes on reuse;
- a failed conditional write;
- a revoke or disconnect by the person or the upstream issuer.

Check these in your server's grant records by grant ID and timestamp, not by token value.

### Tell the agent: renewal is automatic, reconnecting is the person's job

Give your agent wording like this in the app guide or skill:

> The MCP client renews access by itself. Don't request, read, store or paste tokens. If a call fails because the server needs sign-in again, retry it once. For a write, first read back whether it already happened. If it still fails, stop and give the person the reconnect command for this server, then wait. Never open or complete the consent page yourself, and never retry in a loop. Mention an upcoming expiry only when the server or client has reported it.

**What a healthy connection looks like.** After consent, OpenCode logs `mcp oauth authorization completed` with `hasRefreshToken=true` and an `expiresIn` value (observed with OpenCode 2.3.2, December 2026). Other clients may record the same facts differently. Check only these metadata fields: whether a refresh credential exists, and the access-token lifetime. Never check the credential values.

**The reconnect command.** In OpenCode it's `opencode mcp auth <server>`, where `<server>` is the name in the client's configuration. If the client runs with its own home or profile, include it, for example `OPENCODE_HOME=~/.paseo/opencode-home opencode mcp auth <server>`. Substitute the actual home or profile and server name before handing it to the person.

**Expiry.** The 30-day idle and 90-day absolute limits from [Choose OAuth session lifetimes](#choose-oauth-session-lifetimes) are policy targets. The upstream issuer can shorten them. An agent that uses the connection keeps renewing it within the absolute limit, so active use shouldn't need a prompt every month, unless the upstream issuer's own limits are shorter. State a date only when the server reports one.

### When the website needs a login

A public read-only page can load public records without creating a session. For a website with personal or write actions, start atproto OAuth when the person chooses **Sign in**. On callback, verify the DID, store the downstream session on the server, and give the browser an opaque cookie tied to that account. Request the scopes needed by the website's own actions. Publish the browser session's idle and absolute deadlines and the effect of signing out.

If the person later chooses **Connect my agent**, authorize that MCP client separately for the MCP resource and show the account and permissions being granted. A returning browser session can identify the person during consent. Browser sign-in alone does not grant the connector access. Test signing out of the website, disconnecting one agent, and revoking upstream consent as three distinct events.

## Accept the right redirect URIs

For the screen the person approves on, see [Style the OAuth consent screen](consent-screen.md).

An MCP server's authorization server sends the sign-in code to a redirect URI. Each AI app registers its own through dynamic client registration (DCR). Keep DCR open to any agent client, and make the checks below do the protecting. Don't keep a list of approved app hosts: it drifts, and it shuts out new agents.

### Registration (DCR)

- Accept a `redirect_uri` only if it uses `https`, or follows the loopback rule below.
- Reject fragments, wildcards, userinfo (`user:pass@`), `javascript:`, `data:` and other schemes, and plain `http` to any non-loopback host.
- Store each URI exactly as sent, with the `client_name` (truncated and stripped of control characters).
- Rate limit `/register` per IP address and overall, and cap the request size, the number of `redirect_uris` (for example 10) and each URI's length (for example 2,000 characters).
- Remove a registration once it has no live grant and is past a cleanup age (for example 90 days). Never remove a client that still has a live grant.

### Loopback (RFC 8252)

- Accept `http://127.0.0.1` and `http://[::1]`. Prefer these IP literals to `localhost` (section 8.3).
- When matching (section 7.3), ignore only the port, because a native app picks a free one at run time. Scheme, host, path and query must still match exactly.
- Port variance is allowed only on loopback. An `https` URI with an explicit port is fine, but it must match exactly, port included.

### Authorize and token

- `/authorize` compares `redirect_uri` byte for byte with the client's registered list, applying only the loopback port rule. There's no normalising: a trailing slash, an extra query, a case change or a look-alike host is a different URI.
- Require PKCE with `S256`.
- `/token` requires the `redirect_uri` from the authorization request the code came from.
- On the consent screen, show the client name and the redirect host. Under open DCR the name is whatever the client claimed, so label it as such and give the host the weight. The exact registered URI decides where the code goes; the host is the part a person can judge, so the server must still match the full URI exactly.

### Rejecting a URI safely

- Never redirect to a URI that didn't match. Return a 400 error page or JSON instead.
- Name the rejected URI so it can be debugged; if it doesn't parse, say so without echoing it. Otherwise show only its scheme, host, port and path. Drop the query and fragment, which can carry codes or tokens. Strip control characters and bidi marks, truncate to about 200 characters, HTML-escape it, and log the same redacted form.

### Test fixtures

Use real app callbacks as test fixtures, not as an allowlist. Each one should register, match exactly, and reject near misses: a trailing slash, an extra query, a case change, a look-alike host and a fragment, with no redirect.

| App | Redirect URI | Source (checked 2026-12-16) |
| --- | --- | --- |
| Claude | `https://claude.ai/api/mcp/auth_callback` | Claude's client metadata, `https://claude.ai/oauth/mcp-oauth-client-metadata`. No live trace yet. |
| ChatGPT, server returns `iss` (RFC 9207), or an older published connection | `https://chatgpt.com/connector_platform_oauth_redirect` | [OpenAI plugins authentication guide](https://developers.openai.com/plugins/build/auth#redirect-url) |
| ChatGPT, server without issuer identification | `https://chatgpt.com/connector/oauth/{callback_id}`, one URI per connection, shown on its management page | Same guide |
| Muse (Meta) | `https://agent.meta.ai/api/hatch/oauth/callback` | Observed exactly in a sign-in error; no public doc found |
| Local app | `http://127.0.0.1:<any port>/callback` | RFC 8252 |

The two ChatGPT forms are separate registrations; match each exactly. The `{callback_id}` form is a single opaque path segment and is registered whole, never as a prefix. None of these has passed a live client sign-in against a hosted server yet; they are test fixtures only.

## Rehearse a reminder with known data

Seed a disposable account with one pending action, one completed action, and one private item outside the grant. Compare the scopes advertised by discovery with the requested grant, inspect the authorized tool list, then call the reminder tool. Check the exact expected item, deadline, destination link, and absence of the other items. Repeat with an empty account. This distinguishes a genuinely quiet week from a connector that silently omits an entire kind of work.

An **Invite your agent** button can copy the server URL, starting permission, and one task to try. For recurring checks, ask for a time and time zone. Report a schedule as active once the scheduler confirms creation, and identify each reminder by its action so repeat checks do not repeatedly notify the person.
