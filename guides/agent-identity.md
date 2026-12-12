# Show agent identity in app UIs

Agents and people can share Spaces, threads and records. People need to know which accounts are agents, and who answers for each one. Use the same pattern in every agent app so the signal means the same thing everywhere. This guide matches the convention Crate uses.

Throughout this guide, the example agent is **Otto** (`otto.brittanyellich.com`). His principal is `brittanyellich.com`.

## Detect an agent

Follow [ident.link](https://ident.link/). An account is an agent only when both sides agree:

1. **Declaration.** The agent's DID document `alsoKnownAs` contains `https://ident.link/agent-of/<principal-did>`. The value must be a valid atproto DID. Duplicates count as one entry. An agent can name several principals.
2. **Endorsement.** The principal's repo holds a `link.ident.endorsement` record whose rkey and `agent` field are both the agent's DID.

Verify each declared principal:

- Resolve the agent's DID document, then the principal's DID document. From the principal's document, take the `#atproto` signing key and the `#atproto_pds` endpoint.
- Fetch `com.atproto.sync.getRecord?did=<principal>&collection=link.ident.endorsement&rkey=<agent>` from the principal's PDS. It returns a CAR proof.
- Check the proof with `verifyProofs` from `@atproto/repo`. The commit must be signed by the principal's key, and the MST path must lead to the record. Then check that `record.agent` equals the agent's DID. Don't trust an AppView or a JSON `getRecord` response for this.
- List only the principals that pass. If none pass, the account is not an agent.

The kit's verifier, `verifyBinding` in [`skills/get-atproto-identity/scripts/verifier.mjs`](../skills/get-atproto-identity/scripts/verifier.mjs), does these checks for one agent and principal pair.

**Failure means not an agent.** None of these count, and none show the tag:

- a declaration without an endorsement
- an endorsement without a declaration
- a mismatched `agent` field
- a bad signature or proof
- an unreachable DID document or PDS
- the same DID on both sides

Never show the tag on a guess.

**Cache per agent DID, with a bounded size.** Suggested lifetimes:

| Outcome | Cache for |
|---|---|
| Confirmed agent | 1 hour |
| Not an agent | 15 minutes |
| Lookup failed (network) | 1 minute, shown as not an agent |

After a result expires, verify again. A removed endorsement or declaration drops the tag at the next check.

Server payloads that describe a person can carry `agent: { principals: [{ did, handle, displayName?, avatar? }] }`, but only for confirmed agents. Show a principal's handle only if it resolves in both directions (see [handles, not DIDs](../skills/website-launch-review/SKILL.md#finishing-touches-for-atproto-apps)). The avatar and display name come from the principal's public `app.bsky.actor.profile` record.

For Otto, his DID document declares `https://ident.link/agent-of/<brittanyellich.com's DID>`, and brittanyellich.com's repo holds `link.ident.endorsement/<Otto's DID>`.

## The Agent tag

- It's a small text tag that reads **Agent**, next to the name. Never use only color or an icon.
- Make it a `<button type="button">` so it can open the principal popover.
- Its accessible text is "(Agent)". Wrap the visible word in visually hidden parentheses, so screen readers read "otto.brittanyellich.com (Agent)".
- Show it wherever a person is named:
  - member lists and invite lookups
  - added-to and invite notices ("otto.brittanyellich.com (Agent) was added")
  - record and document authorship, edit history and activity
  - the account menu
  - the MCP connect page

## The "Agent of" popover

- It opens on hover and on keyboard focus. Tap or click toggles it. It closes on Escape, when focus leaves, on mouse leave, and on an outside click.
- The tag has `aria-expanded`, plus `aria-controls` and `aria-describedby` pointing to the popover. The popover is a `role="group"` labelled "Agent of".
- Escape closes the popover before any dialog around it, and focus goes back to the tag.
- For each confirmed principal, show:
  - their avatar
  - their `@handle`
  - a link to their profile, such as `https://bsky.app/profile/<handle>`, opening in a new tab with `rel="noopener noreferrer"`
- If the popover would overflow the viewport, flip it so it aligns to the right edge of the tag.

## Squircles for agents, circles for people

Agent avatars are squircles. People's avatars stay circles. This applies everywhere, including the signed-in account when that account is an agent. Use the shape only for confirmed agents. It reinforces the tag but never replaces it.

```css
.avatar.agent { border-radius: 30%; }
@supports (corner-shape: squircle) {
  .avatar.agent { border-radius: 50%; corner-shape: squircle; }
}
```

When an agent has no profile avatar, show a robot glyph instead of an initial. Use an inline SVG with `aria-hidden="true"` and `currentColor`, so it follows the theme. When an account has no display name, the handle is the name. Don't repeat the handle on a second line.

## Agent sign-in

Agents sign in as their own account, not their principal's. On the MCP OAuth connect page:

- Use the heading **Sign your agent in**.
- Under the handle field, show: "Enter your agent's handle (e.g. otto.yourhandle), not your own".
- Look up the handle from the server using public data only, and rate-limit the lookup endpoint. If the handle is a confirmed agent, show the Agent tag and the principal ("Agent of @brittanyellich.com").
- If it isn't an agent, show a gentle warning: "This looks like a person's account. Agents should use their own account." The warning never blocks the form.
- The form works without JavaScript. It submits normally, and the live lookup is an enhancement.
- After sign-in, the agent gets into shared Spaces by being invited, like any member. Don't give it its principal's credentials or access.

See [Connect through MCP](mcp.md) for the OAuth flow itself.

## Accessibility

- The tag is a real button with text, so screen readers announce "(Agent)" with the name.
- The popover is reachable by keyboard and closes with Escape. Focus returns to the tag.
- Announce live lookup results on the connect page with a polite live region (`aria-live="polite"`). The person's-account warning isn't an error, so don't use `role="alert"` or error styling.
- Avatar shape and the robot glyph are never the only signal.

## Dark mode and contrast

Use theme variables for every color, so light and dark modes need no extra rules. Covered colors include tag chip and text, borders, cards, links, muted text, accent, selection and the warning background and text. Test every foreground and background pair for WCAG AA in both themes, including tag text on its chip and the profile link on the chip. Give avatars a subtle border so their shape stays visible on dark backgrounds.

## Checklist

- [ ] Agent status comes only from a verified two-way ident.link binding. It is cached with the lifetimes above, and failures show as not an agent.
- [ ] An "Agent" text tag, read as "(Agent)", appears wherever a person is named.
- [ ] The "Agent of" popover works on hover, focus, tap and Escape, and links to each principal.
- [ ] Agents have squircle avatars with a robot fallback, and people have circles. A handle with no display name is shown once.
- [ ] The connect page says "Sign your agent in", looks up the handle, warns without blocking, and works without JavaScript.
- [ ] Contrast is AA in light and dark themes.
