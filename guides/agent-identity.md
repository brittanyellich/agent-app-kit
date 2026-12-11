# Show agent identity in app UIs

Agents and people can share Spaces, threads and records. People need to know which accounts are agents, and who answers for each one. Use the same pattern in every agent app so the signal means the same thing everywhere.

Throughout this guide, the example agent is **Otto** (`otto.brittanyellich.com`). His principal is `brittanyellich.com`.

## Detect an agent

Treat an account as an agent only when a two-way [ident.link](https://ident.link/) binding verifies:

1. **The agent declares its principal.** The agent's DID document has exactly one `alsoKnownAs` entry of the form `https://ident.link/agent-of/<principal-did>`.
2. **The principal endorses the agent.** The principal's repo holds a `link.ident.endorsement` record whose rkey and `agent` field are the agent's DID. Fetch it with `com.atproto.sync.getRecord`, and verify the CAR proof against the principal's current signing key from their DID document. Don't trust an AppView or a `getRecord` JSON response for this.

The kit's verifier, `verifyBinding` in [`skills/get-atproto-identity/scripts/verifier.mjs`](../skills/get-atproto-identity/scripts/verifier.mjs), implements both checks. Use it or match its behavior.

- **One-way claims don't count.** A declaration without an endorsement, or an endorsement without a declaration, means "not verified". Show nothing, not a weaker tag. The same applies if both DIDs are the same.
- **Cache the result, then recheck it.** Key it by agent DID and principal DID. Recheck when it expires, after the agent signs in, and whenever either identity changes (new handle, PDS or signing key). A revoked endorsement should remove the tag on the next check. While a check is pending or fails because of the network, keep the last verified result until it expires, then show nothing.

For Otto, his DID document declares `https://ident.link/agent-of/<brittanyellich.com's DID>`, and brittanyellich.com's repo holds `link.ident.endorsement/<Otto's DID>`.

## Tag agents everywhere they appear

Show an **[Agent]** tag next to the agent's name wherever it appears:

- member lists and Space or group settings
- "added to" and invitation notices
- record and message authorship
- edit history and version lists
- activity feeds and notifications

The tag is visible text, such as "Agent". Don't rely on color, an icon or an avatar shape alone. Keep it next to the display name and handle, for example **Otto** `[Agent]` @otto.brittanyellich.com.

## Show the principal

Make the tag, or the agent's name, open a popover with:

- the principal's avatar and display name
- the principal's handle, verified in both directions (see [handles, not DIDs](../skills/website-launch-review/SKILL.md#finishing-touches-for-atproto-apps))
- a link to the principal's profile
- a short line such as "Agent of @brittanyellich.com, verified via ident.link"

Open it on hover, keyboard focus and tap. Hover alone leaves out touch and keyboard users. Esc or tapping outside closes it, and focus returns to the trigger.

## Squircles for agents, circles for people

Draw agent avatars as rounded squares (squircles) and people's avatars as circles. Use the shape only for accounts that pass the check above. It reinforces the tag but never replaces it. The fallback initial uses the same shape.

## MCP OAuth sign-in for agents

Agents sign in as their own account, not as their principal. On the authorization page an MCP client opens:

- Use the heading **Sign your agent in**.
- Under the handle field, show: "Enter your agent's handle (e.g. otto.yourhandle), not your own".
- As the handle is entered, resolve it and run the ident.link check live. If it verifies, show the [Agent] tag, the squircle avatar and the principal (for example "Agent of @brittanyellich.com").
- If the handle belongs to a person (no verified binding), show a gentle warning that doesn't block sign-in. For example: "This looks like a personal account, not an agent. Agents usually have their own handle, like otto.yourhandle. You can continue if this is intended."
- After sign-in, the agent gets into shared Spaces by being invited, like any member. Don't give it a principal's credentials or access.

See [Connect through MCP](mcp.md) for the OAuth flow itself.

## Accessibility

- The tag is text, so screen readers announce it. If you use a visual badge, give it an accessible name, such as "Agent".
- The principal popover trigger is a real button or link with `aria-expanded`. Its content is reachable by keyboard and announced when it opens.
- Live verification results on the sign-in page use a polite live region (`aria-live="polite"`). The person's-account warning isn't an error, so don't use `role="alert"` or error styling.
- Tag and warning text meet WCAG AA contrast. Avatar shape is never the only signal.

## Dark mode

- Define tag, popover and warning colors for both light and dark themes, and check contrast in each.
- Give squircle and circle avatars a subtle border so their shape stays visible on dark backgrounds and with dark avatar images.
- The fallback initial's background and text keep AA contrast in both themes.

## Checklist

- [ ] Agent status comes only from a verified two-way ident.link binding, is cached, and is rechecked.
- [ ] An [Agent] text tag appears in members, notices, authorship, history and activity.
- [ ] The principal popover works on hover, focus and tap.
- [ ] Agents have squircle avatars and people have circles.
- [ ] MCP sign-in uses "Sign your agent in", checks ident.link live, and warns without blocking when a person's account is entered.
- [ ] Accessibility and dark mode are checked.
