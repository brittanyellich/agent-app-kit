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
| Sign-in | OAuth 2.1, PKCE S256, Dynamic Client Registration (DCR), and where the metadata is. | Clients register themselves; nobody needs a client ID from you. See [Connect through MCP](mcp.md) for DCR redirect URI rules. |
| Scopes | Each scope with a plain description. | So an agent asks only for what the task needs. |
| Lifetimes | Access token lifetime, and refresh lifetime and whether use extends it. | So a scheduled agent knows whether it can run unattended. |
| First call | One read-only tool, such as `whoami`, and what it confirms. | Confirms the account and permissions before anything changes. |
| Limits and errors | Rate limits, size limits, the rules below, and what each error status means **in your app**. | Agents retry by default; say how to do it safely. |

## Rules to include word for word

- **Re-read, never re-post.** After a timeout or unclear error, read the current state first. Never repeat a write: it may already have happened.
- **Unknown query parameters are ignored.** Some clients add their own, such as OpenCode's `?codemode=false`. Your server must accept and ignore them; never fail or change behavior because of one. Match on the path, not the whole URL, and never put a client-added parameter into a resource or audience comparison.

## Error rows are per app

`DEFAULT_ERRORS` says 401 means sign in, 403 means signed in but not allowed, and 429 means wait for `Retry-After`. If a status means something else in your app, set `errors` to your own rows. For example, TabHoard answers 403 to a cross-origin browser request, which says nothing about the agent's access:

```js
errors: [
  DEFAULT_ERRORS[0],
  { status: 403, meaning: 'a cross-origin browser request was refused', action: 'call from your MCP client or server, not a web page on another origin' },
  DEFAULT_ERRORS[2],
]
```

The OAuth error helper follows RFC 6750: `invalid_request` 400, `invalid_token` 401, `insufficient_scope` 403.

## Discovery: metadata and 401

Serve protected-resource metadata ([RFC 9728](https://www.rfc-editor.org/rfc/rfc9728)) at both:

- the root, `/.well-known/oauth-protected-resource`;
- the path form, `/.well-known/oauth-protected-resource/mcp` (the MCP path appended).

Clients differ in which one they try first. Both return the same JSON, whose `resource` is the exact MCP URL.

A request to the MCP without a valid token gets a 401 with:

- `WWW-Authenticate: Bearer error="invalid_token", resource_metadata="<metadata URL>"`, which clients follow;
- a short JSON body naming the same URL, for a model or person reading the raw reply;
- `Cache-Control: no-store`.

Neither the header nor the body echoes the request, its token, or its query string.

## In the MCP server

Return `serverInstructions(config)` as `instructions` in the `initialize` result. Keep it short: clients often put it in the model's context on every turn. It carries the purpose, scopes, lifetimes, the metadata URL, the first call, limits and the rules; the agent is already connected, so it omits the MCP URL.

## Keep them in sync

Generate all four from one config at build or request time instead of hand-editing copies. The tests fail if a surface drops the MCP URL, the first call or a rule.
