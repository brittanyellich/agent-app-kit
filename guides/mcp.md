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

### When the website needs a login

A public read-only page can load public records without creating a session. For a website with personal or write actions, start atproto OAuth when the person chooses **Sign in**. On callback, verify the DID, store the downstream session on the server, and give the browser an opaque cookie tied to that account. Request the scopes needed by the website's own actions. Publish the browser session's idle and absolute deadlines and the effect of signing out.

If the person later chooses **Connect my agent**, authorize that MCP client separately for the MCP resource and show the account and permissions being granted. A returning browser session can identify the person during consent. Browser sign-in alone does not grant the connector access. Test signing out of the website, disconnecting one agent, and revoking upstream consent as three distinct events.

## Accept the right redirect URIs

An MCP server's authorization server sends the sign-in code to a redirect URI. Each AI app registers its own, either through dynamic client registration (DCR) or a Client ID Metadata Document (CIMD). Get this wrong and either the app can't connect, or a code can reach someone else.

### Known callbacks

| App | Redirect URI | Source |
| --- | --- | --- |
| Claude (claude.ai, Claude Desktop) | `https://claude.ai/api/mcp/auth_callback` | Claude's client metadata, `https://claude.ai/oauth/mcp-oauth-client-metadata` |
| ChatGPT | `https://chatgpt.com/connector_platform_oauth_redirect` when your server returns `iss` (RFC 9207); otherwise `https://chatgpt.com/connector/oauth/{callback_id}` | [OpenAI authentication guide](https://developers.openai.com/apps-sdk/build/auth); stable CIMD `https://chatgpt.com/oauth/client.json` |
| ChatGPT app review | `https://platform.openai.com/apps-manage/oauth` | Same guide |
| Muse (Meta) | `https://agent.meta.ai/api/hatch/oauth/callback` | The callback Muse sends at registration, as observed in a working integration; no public doc found |
| Local apps (Codex, Claude Code, editors) | `http://127.0.0.1:<port>/...` or `http://[::1]:<port>/...` | RFC 8252 loopback rule, below |

Apps change these. Check each against its source before you rely on it, and record the date you checked.

### Two policies, one matching rule

- **Open DCR.** Accept any `https` URI plus loopback. Any app can connect without your help. This is safe only because of the matching rule.
- **Curated DCR.** Accept only the URIs in the table, plus loopback, plus URIs you add per app. A rejected app needs a code change, but a registration can never point a code at an arbitrary site.

Either way, once a client is registered:

- `/authorize` compares `redirect_uri` byte for byte with the client's registered list. No normalising: a trailing slash, extra query, case change, fragment or look-alike host is a different URI.
- `/token` requires the exact `redirect_uri` the code was issued for.
- Loopback (RFC 8252 section 7.3): for `127.0.0.1` and `[::1]`, ignore the port when matching, since native apps pick a free port at run time. Match scheme, host and path exactly. Prefer IP literals to `localhost` (section 8.3). Never accept plain `http` for any other host.
- Reject fragments, and `javascript:`, `data:` and custom schemes unless you've vetted the app.

### Rejecting a URI safely

- Never redirect to a URI that didn't match. Return a 400 page or JSON error instead; redirecting with `error=` to an unverified URI is an open redirect.
- If you show the rejected URI to help debugging, show scheme, host and path only. Drop the query and fragment (they can carry codes or tokens), strip control characters and bidi marks, truncate to about 200 characters, and HTML-escape it. Log the same redacted form.

### Share one allowlist

If several of your services accept the same apps, keep the table in one module or JSON file that every server imports, with the source and checked date beside each entry. Add an app by adding a row; no server should name an app's URI itself. A test in each server should load the shared file, so a change can't reach one service and miss another.

### Onboarding checklist for a new app

1. Find the URI in the app's own metadata or docs. If there's none, capture what it sends at registration and mark it as observed.
2. Add it to the shared table with its source and date.
3. Add a regression test: DCR accepts it; `/authorize` accepts the exact URI and rejects a trailing slash, extra query, case change, look-alike host and fragment, without redirecting; `/token` rejects a different URI.
4. Connect once from the real app and check the code arrives.
5. Re-check the source when the app changes its connector setup.

## Rehearse a reminder with known data

Seed a disposable account with one pending action, one completed action, and one private item outside the grant. Compare the scopes advertised by discovery with the requested grant, inspect the authorized tool list, then call the reminder tool. Check the exact expected item, deadline, destination link, and absence of the other items. Repeat with an empty account. This distinguishes a genuinely quiet week from a connector that silently omits an entire kind of work.

An **Invite your agent** button can copy the server URL, starting permission, and one task to try. For recurring checks, ask for a time and time zone. Report a schedule as active once the scheduler confirms creation, and identify each reminder by its action so repeat checks do not repeatedly notify the person.
