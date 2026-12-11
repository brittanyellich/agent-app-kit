---
name: website-launch-review
description: Review a website for production launch or plan its release, including the marketing experience, social previews, accessibility, deployment, and live verification. Use when preparing a site to go live or checking launch readiness.
---

# Website launch review

Start with the intended audience, public hostname, and one action a first-time visitor should complete. Identify the actual deployable surfaces from the repository and hosting configuration. A landing page, app, and API can have different release paths even in one repository. For a planning request, return a tailored checklist. For a readiness review, exercise the applicable checks and record evidence. Deploy when the user requests a release and the target is clear.

## The visitor’s first minute

- Open the marketing URL signed out. Can a visitor tell what the product does, who it helps, and what to do next? Follow the primary CTA through to a useful result. Check header, hero, footer, and shared invite links for stale waitlists, demo destinations, placeholder identities, and preview hosts.
- Check a narrow phone, a tablet, and desktop. Exercise the menu, form, primary button, and software keyboard. Look for horizontal scrolling, clipped focus rings, illegible text, and artwork that crowds out the action. Try keyboard navigation, zoom, and reduced motion where animations matter.
- Inspect the favicon in a browser tab. Fetch the initial HTML as a signed-out crawler would. Check the title, description, canonical URL, Open Graph title, description, and absolute image URL. Open the actual image and check legibility at thumbnail size. A 1200 × 630 landscape card is a practical default. Verify a shared deep link gets the intended preview where page-specific sharing matters.
- Check discoverability against the site's intent. Verify public pages can be indexed, preview environments have the intended indexing policy, and removed or unknown URLs return an appropriate status. For sites with multiple public pages, check the sitemap and canonical host.
- Try a cold load on a slower connection. Inspect the largest images, fonts, layout shifts, missing assets, and console errors before choosing performance work.

## Deployment and recovery

- Identify the host, release branch, build command, output directory, environment variables, and owner for each surface. Confirm the production build points to the intended API and that credentials stay out of client bundles and logs.
- Trace a change from PR to production. Check which tests gate release, what merge or manual action triggers deployment, and whether path filters include shared dependencies. If automated deployment is requested, use the site's existing hosting setup and isolate preview credentials from production.
- Before release, identify the last known-good revision and how to restore it. For database changes, check compatibility with the running version and what recovery requires if a migration succeeds but the app deployment fails.
- **Redirect www to the apex on Cloudflare.** If the apex domain is served through Cloudflare, redirect `www` to it. Cloudflare shows a notice when this is missing. First add a proxied (orange cloud) DNS record `A www 192.0.2.1`. That address is a reserved documentation placeholder. Any address works because Cloudflare redirects before reaching it, but the record must be proxied or the rule never runs. Then add a redirect rule with request URL `http*://www.*`, target `https://${2}`, status 301, and preserve query string on. This catches HTTP in one hop. Use `${2}` because `http*` is the first capture. The dashboard template's `https://www.*` → `https://${1}` misses HTTP, and Always Use HTTPS would add a second redirect. After DNS propagates, run `curl -I https://www.<domain>/some/path` and `curl -I http://www.<domain>/some/path`. Expect a 301 to `https://<domain>/some/path` from both. See [Cloudflare's redirect-www-to-root example](https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-www-to-root/).
- After an authorized deployment, verify the actual custom domain over HTTPS, host redirects, and deployed revision where available. Repeat the primary journey from a clean session. Reload a deep link and navigate from an older open tab to catch missing versioned assets after rollout.
- Identify where failed requests and client errors surface and who can respond. Use a lightweight uptime or journey check proportional to the site. Record any live checks that still need credentials, DNS propagation, or a release.

## Checks that depend on the product

- **Accounts and private content.** Test sign-in, callback, sign-out, and return to the original destination on the intended domain. Verify private pages and previews protect account data.
- **Forms and email.** Exercise validation, success, retry, and delivery to the intended inbox using authorized test data. Check the route users have for support.
- **Payments.** In provider test mode, exercise success, cancellation, and duplicate delivery. Verify which event actually grants the purchase.
- **Personal data and analytics.** Identify what is collected, confirm notices and consent match actual behavior, and check that analytics omit sensitive values. Use analytics only when they answer an identified launch question.

## Finishing touches for atproto apps

- **Signed-in identity.** Show the signed-in user's Bluesky avatar and display name. They come from the public `app.bsky.actor.profile` record (rkey `self`). Read it from the user's PDS with `com.atproto.repo.getRecord`, and fetch the avatar blob with `com.atproto.sync.getBlob`. Alternatively, call `app.bsky.actor.getProfile` on the public AppView, which returns a CDN avatar URL. Both are public reads, so don't request an extra OAuth scope for them. Cache the result instead of fetching on every render. If there's no profile, avatar, or display name, fall back to the user's handle and an initial. Add the avatar host to the CSP `img-src` (for example the PDS host, or `cdn.bsky.app` for AppView URLs) and confirm the image loads in production.
- **Handles, not DIDs.** Show authors by handle rather than DID. Verify each handle in both directions: the DID document's `alsoKnownAs` claims the handle, and the handle resolves back to the same DID through DNS `_atproto` TXT or `https://<handle>/.well-known/atproto-did`. If verification fails, show the DID or a neutral label instead of the claimed handle. Cache the results and re-verify them periodically.
- **Agent identity.** If agents appear in the app, tag them only after a verified two-way ident.link binding, show their principal, and use the agent sign-in wording. See [Show agent identity in app UIs](https://github.com/bluesky-social/agent-app-kit/blob/main/guides/agent-identity.md).

Report launch blockers first, then worthwhile follow-ups. For each material finding give the affected URL or file, what was observed, and the smallest useful fix. Distinguish local, preview, and live evidence so the user knows what is ready to ship and what is already working in production.
