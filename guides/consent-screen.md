# Style the OAuth consent screen

When an agent client connects to your app's MCP server, the person approves access on a screen your OAuth server serves. This guide gives a template for that screen. The page uses plain HTML and CSS, with no JavaScript. Its job is to help the person decide, and to be honest about what they're approving.

The template is in [`templates/consent/`](../templates/consent/):

- `render.mjs`: functions that return the two screens as HTML. Every value is escaped.
- `consent.css`: brand tokens, layout, dark mode, focus styles and mobile rules.
- `mock-issuer.mjs`: a **mock preview** that shows how the decision is wired. It isn't an OAuth server.
- `consent.test.mjs`: checks for no-JS use, escaping, keyboard and screen readers, mobile layout and Cancel behavior.

Run the tests and the preview:

```sh
node --test templates/consent/
node templates/consent/mock-issuer.mjs   # then open http://127.0.0.1:8787/preview and /preview/handle
```

The fixture app (Example Notes), client, scopes, lifetime and revoke text are examples only. Replace each one with your app's real values.

## Two screens, two owners

1. **Handle entry. Your issuer serves it.** The person types their handle, and your server sends them to their own PDS to sign in. This screen never asks for a password.
2. **The PDS sign-in. The person's PDS serves it.** You don't control or style it. Don't make your screens look like it.
3. **Consent. Your issuer serves it again**, after the PDS sends the person back. This is the main template.

## What the consent card shows

From top to bottom:

- **Your brand header**, kept small. It shows whose server is asking.
- **The client's name, with an "Unverified app" badge.** The client chose its name at registration, and nothing checked it. The template strips control and bidi characters, cuts the name to 60 characters and escapes it. A one-line note says the name is self-asserted.
- **The redirect host**, shown prominently. This is where the browser goes next, and it's the one fact your server has verified. Take it from the registered redirect URI your server validated, not from the query string.
- **The signed-in account, as a handle**, so the person can catch a wrong account. If there's no handle, leave the line out. Don't fall back to the DID.
- **Permissions**, one plain-language line per granted scope. Describe what the app can do, not the scope name.
- **Lifetime and revoke note.** State only what your server enforces. Leave the note out if you don't know. If idle expiry restarts on each renewal, say so. Revoking can depend on the client, so name the place your server always provides. Don't say "forever", and don't promise that access refreshes without the person.
- **Cancel and Allow.** These are two native submit buttons in one POST form. Cancel comes first in the source, so pressing Enter in the form never allows.

## Integration contract

The template only displays. Your OAuth server decides. Before it calls `renderConsent`, it must have:

- validated `client_id`, an exact registered `redirect_uri` ([redirect URI rules](mcp.md#accept-the-right-redirect-uris)), PKCE S256, `resource`, scopes and `state`;
- stored those values in a server-side **interaction** record. The record is bound to your issuer, to this browser (a hash of an HttpOnly cookie) and to a random CSRF token;
- confirmed which account signed in upstream.

Pass in only values from that record: the client name, the redirect host, the account, permission text for the granted scopes, and lifetime and revoke text from your policy.

On `POST` of the decision:

1. Look up the interaction. Check that it belongs to this issuer, that the cookie hash matches, and that the CSRF token matches (compare in constant time). If any check fails, show an error page. **Never redirect** on a failed check, because an unverified request must not be able to send the browser anywhere.
2. Consume the interaction, so it can be used only once.
3. Re-check that the client still has that redirect URI registered.
4. **Cancel**, or any value other than `allow`: write no grant and issue no code. Redirect to the validated redirect URI with `error=access_denied`, `state` and `iss`.
5. **Allow**: issue the code, then redirect with `code`, `state` and `iss`. Grant lifetimes and refresh behavior are set by your token endpoint ([session lifetimes](mcp.md#choose-oauth-session-lifetimes)), not by this page.

Send `headers()` from `render.mjs` on every page, error pages included: `no-store`, and a CSP with no scripts and `frame-ancestors 'none'`.

Browsers apply `form-action` to the redirect that follows a form post, not just to the post itself. With `form-action 'self'` alone, Chrome blocks the 303 back to the app, and nothing happens when the person clicks. So:

- **Consent screen:** `headers(<origin of the validated redirect URI>)`. This adds that one origin to `form-action`.
- **Handle screen:** `headers('https:')`. You can't know the PDS origin until the handle resolves.
- **Error pages:** `headers()`.

We confirmed this in Chrome with JavaScript turned off. Check Firefox and Safari on your own deployment.

## Mock preview vs real wiring

`mock-issuer.mjs` only shows the interaction, CSRF, issuer binding and the decision. It does not:

- register clients or validate authorization requests;
- sign anyone in, or talk to a PDS;
- issue real tokens, refresh tokens or expiry.

It keeps grants in memory so the tests can show that Cancel writes none. In your app, connect `renderHandleEntry` and `renderConsent` to your real OAuth server's interaction store. Keep the same checks.

## Accessibility and layout

- The page sets `lang`. It has a skip link, a `main` landmark and a card labelled by its heading. Inputs have labels, and errors use `aria-describedby` and `role="alert"`.
- All controls are native, with no positive `tabindex`. A 3px `:focus-visible` outline shows focus.
- The card is fluid, up to 28rem wide. Below 30rem, the buttons stack full width, at least 44px tall, with Cancel first.
- The CSS supports dark mode, forced colors and reduced motion.
- Before you ship your branded version, test it with a keyboard only, a screen reader, a 320px-wide viewport and JavaScript turned off.
