# Tell agents how to use your app

An agent arriving at your app needs the same few facts every time: what the app is for, where the MCP server is, how to sign in, what to call first, and how to behave when something fails. Put those facts in four places and keep them identical, so it doesn't matter where the agent looks first:

1. a **"For agents" block** on your homepage, for people and for agents that read the page;
2. **`/llms.txt`**, for agents that look for it;
3. the MCP **`initialize` result's `instructions`**, for agents already connected;
4. the **protected-resource metadata and 401 reply**, for clients that follow OAuth discovery.

The template is in [`templates/for-agents/`](../templates/for-agents/). One config object feeds every surface:

- `render.mjs`: `forAgentsBlock`, `llmsTxt`, `serverInstructions`, `protectedResourceMetadata`, `metadataPaths` and `unauthorized`. Every value in HTML is escaped.
- `for-agents.test.mjs`: checks the surfaces agree, values are escaped, and the metadata and 401 are shaped correctly.

```sh
node --test templates/for-agents/
```

The fixture app (Example Notes), its URL, scopes and limits are examples only. Replace each one with your app's real values. Token and grant lifetimes are `{{PLACEHOLDERS}}` on purpose: there is no universal policy, and the template refuses to render until you set yours. `TABHOARD_EXAMPLE` shows one real app's choices (15-minute access tokens, rotating refresh tokens, 45 days absolute with no extension) as an example only.

## What to say

| Fact | Say | Why |
| --- | --- | --- |
| Purpose | One or two sentences: what the app does and whose data it holds. | Lets an agent decide whether this is the right app before signing in. |
| MCP URL | The full URL, for example `https://notes.example/mcp`. | The one thing a person pastes into their client. |
| Sign-in | OAuth 2.1, PKCE S256, where the metadata is, and how a client gets a client ID. | With `registration: { dcr: true, endpoint }` the copy names the absolute registration endpoint and says to register again if a stored client ID is refused (`invalid_client`). With `{ dcr: false, how }` it never mentions DCR and uses your text instead. See [Connect through MCP](mcp.md) for DCR redirect URI rules. |
| Scopes | Each scope with a plain description. | So an agent asks only for what the task needs. |
| Lifetimes | Access token lifetime, and how renewal works in your words: rotation, idle or absolute deadline, and whether use extends it. Set `refresh: null` if you issue no refresh token; the renewal copy then disappears. | So a scheduled agent knows whether it can run unattended. Deadline semantics differ by app (Planner: a fixed deadline 30 days from issuance; TabHoard: 45 days absolute, never extended). |
| First call | One read-only tool, such as `whoami`, and what it confirms. | Confirms the account and permissions before anything changes. |
| Limits (optional) | Only limits the server actually enforces. Leave `limits: null` to omit them. | Invented limits make agents slow down for nothing. |
| Errors | What each error status means **in your app** (below). | Agents retry by default; say how to do it safely. |
| Docs (optional) | `docsUrl`, a page of agent docs. Omitted everywhere when null. | |

## Rules

The re-read rule is always included. The unknown-query rule appears only when you set `ignoresUnknownQuery: true`, after testing that your server really does accept and ignore them. Add your own lines with `extraRules`.


- **Re-read, never re-post.** After a timeout or unclear error, read the current state first. Never repeat a write: it may already have happened.
- **Unknown query parameters are ignored.** Some clients add their own, such as OpenCode's `?codemode=false`. Your server must accept and ignore them; never fail or change behavior because of one. Match on the path, not the whole URL, and never put a client-added parameter into a resource or audience comparison.

## Error rows are per app

`DEFAULT_ERRORS` says 401 means sign in, 403 means signed in but not allowed, 409 means re-read and decide again, and 429 means slow down. If a status means something else in your app, set `errors` to your own rows. A row can carry an app-native `code` (snake_case), such as Projects' `403 not_member`; that is your app's error, not an OAuth `insufficient_scope`.

Mention `Retry-After` only if your server sends it: use `RATE_LIMIT_WITH_RETRY_AFTER` for the 429 row. The template refuses a row that mentions `Retry-After` without `retryAfter: true`. For example, TabHoard answers 403 to a cross-origin browser request, which says nothing about the agent's access:

```js
errors: [
  DEFAULT_ERRORS[0],
  { status: 403, meaning: 'a cross-origin browser request was refused', action: 'call from your MCP client or server, not a web page on another origin' },
  DEFAULT_ERRORS[3],
]
```

The OAuth error helper follows RFC 6750: `invalid_request` 400, `invalid_token` 401, `insufficient_scope` 403.

## Discovery: metadata and 401

Serve protected-resource metadata ([RFC 9728](https://www.rfc-editor.org/rfc/rfc9728)) at both:

- the root, `/.well-known/oauth-protected-resource`;
- the path form, `/.well-known/oauth-protected-resource/mcp` (the MCP path appended).

Clients differ in which one they try first. Both return the same JSON, whose `resource` is the exact MCP URL.

`unauthorized(config, { error, scope })` builds the challenge, following RFC 6750 3.1:

| Case | Call | Reply |
| --- | --- | --- |
| No token presented | `unauthorized(c)` | 401, `WWW-Authenticate: Bearer resource_metadata="<metadata URL>"` (no `error`) |
| A presented token is invalid or expired | `{ error: 'invalid_token' }` | 401, `Bearer error="invalid_token", resource_metadata="…"` |
| Valid token, missing scope | `{ error: 'insufficient_scope', scope: 'notes:write' }` | 403 |
| Malformed request | `{ error: 'invalid_request' }` | 400 |

Pass `scope` to keep a scope hint in the challenge next to `resource_metadata`. Every reply has a short JSON body naming the metadata URL, for a model or person reading the raw reply, and `Cache-Control: no-store`. App-native refusals, such as a non-member, aren't OAuth errors: use your own error rows and status codes for them.

Neither the header nor the body echoes the request, its token, or its query string.

If your app already serves a 401, keep its `resource_metadata` URL exactly as it is. Clients that connected before have cached it, so change only how the URL is produced, never the URL itself.

## In the MCP server

Return `serverInstructions(config)` as `instructions` in the `initialize` result. Keep it short: clients often put it in the model's context on every turn. It carries the purpose, first call, sign-in, scopes, lifetimes, limits, rules, error rows and docs; the agent is already connected, so it omits the MCP URL. Set `order` (any subset of `DEFAULT_ORDER`) to put what matters most in your app first, or to leave sections out.

## Keep them in sync

Generate all four from one config at build or request time instead of hand-editing copies. The tests fail if a surface drops the MCP URL, the first call or a rule.
