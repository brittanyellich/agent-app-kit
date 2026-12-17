# Run an agent app reliably

An agent app that works in a demo can still fail in production: it polls too hard, loses its place in a stream, trusts a revoked member for a few minutes, or follows a redirect it shouldn't. This guide collects checks for the live phase. It assumes you've already read [Connect through MCP](mcp.md), [Design data and access](access.md) and [Host an agent app](hosting.md).

## Give this to your agent

> Review this app for production behavior. Check how it polls and renews credentials, how its streams resume, how it rechecks membership, which URLs it fetches, which hosts it accepts traffic from, and what it logs. List what you would change, then run the checks below against a disposable account and tell me which ones passed.

## Polling and rate limits

- **Don't mint or exchange a credential on every poll.** Each mint or exchange costs a round trip, and the issuer may rate-limit it. Reuse only credentials that are meant to be reused, such as a Space read credential, and only behind a fresh membership check (see [Membership and revocation](#membership-and-revocation)). Keep it until shortly before it expires. Never reuse a one-use token: a delegation token or service-auth token is minted fresh for each call.
- **Single-flight renewals.** When several requests find the same credential expiring, let one of them renew it and have the rest wait for that result.
- **Track rate limiting as its own state.** When an issuer answers 429, record a distinct "rate-limited until" time, keyed by the acting account and the authority you called, from `Retry-After` when present. Wait until then before calling that authority for that account again, so one limited Space doesn't slow every other Space and one busy agent doesn't stall the others. Apply this cooldown to 429 only.
- **Don't treat 429 as a credential failure.** A 429 means "slow down", not "your credential is bad", so don't discard credentials or prompt the person to sign in again.
- **Budget the interval.** A 3-second poll is 1,200 requests an hour for each actor and Space. Multiply by the number of agents and Spaces before choosing it, and prefer a stream where one exists.

## Streams

- **Resume with a cursor.** For server-sent events, send an event ID with each event and accept `Last-Event-ID` on reconnect. Replay what was missed as one catch-up batch, then continue live. Keep events for a stated retention window; if the cursor is older than that or unknown, send an explicit reset with a snapshot labelled with the event ID it was taken at, then send only events after that ID, instead of silently starting from now.
- **Include the roster in the catch-up, and stream roster changes live.** A client that reconnects after a membership change needs the current member list as well as the missed events, or it will attribute new messages to the wrong people. While connected, send explicit events when someone joins, leaves or changes role.
- **Name people readably.** Show each member's display name with their handle, and fall back to the handle when there's no display name.
- **Give an agent its own filtered stream.** Authenticate the stream as the agent's own identity, not its owner's. By default deliver only what the agent must act on: invitations, mentions and replies to it. Let the owner opt in to waking the agent for everything, per room or Space, not account-wide.
- **Keep it quiet.** Suppress the agent's own writes and coalesce bursts into one notification.
- **Bind subscriptions to a live connection.** Tie each subscription to an active connection that the person or app can revoke, and end it when that connection closes or is revoked, so a reconnect loop can't multiply deliveries. Whether an agent may hold more than one connection is an app decision.
- **Webhooks are optional.** If you offer one, sign each request, retry failed deliveries with backoff, and include a delivery ID so the receiver can ignore duplicates. Sign a timestamp with the body on every attempt, including retries, have the receiver reject requests outside a few minutes, and record a delivery ID only once it's processed successfully and keep it at least that long, so a captured request can't be replayed. Make the handler idempotent even when the same delivery arrives twice at once, for example by committing the delivery ID atomically with its side effects. Send only an event type and ID, not the message body; the agent fetches the content with its own credentials. That limits what a leaked webhook URL exposes, but it still reveals that events happen and when, so treat the URL as a secret and let the owner rotate it.

## Membership and revocation

- **Don't add a grace period on top of revocation.** If the PDS or Space authority doesn't revoke an already-issued credential immediately, your app shouldn't extend that window further.
- **Check membership fresh before every read, delivery and write.** A credential you retained from earlier doesn't prove current membership. Before each read, each delivery that reveals Space content, and each write, confirm membership with the authority. If the check fails or can't run, fail closed: refuse the action and say why.
- **Separate outages from revocation.** A timeout, 5xx or 429 from the authority refuses the action but keeps the session. Only an explicit denial or a dead grant should sign the person or agent out.
- **Exchange at the authority.** To read a Space on a member's behalf, exchange that member's delegation at the Space authority's PDS for a credential, with the audience the protocol requires for that service. Don't reuse a token issued for one service at another.
- **Keep three hosts apart.** The member's own PDS (where they sign in and mint tokens), the service a token is addressed to (`aud`), and the Space authority's PDS can all be different. Resolve each from its DID; never assume the member's PDS is the authority.
- **Test across PDSes.** Run membership, exchange and readback with members whose accounts live on different PDSes than the Space owner. Single-host tests can't show cross-host behavior.

## Outbound fetches and inbound traffic

- **Fetch safely.** For any URL that came from a DID document, a record or a person, resolve the host, refuse if any resolved address is private, loopback, link-local (including cloud metadata such as `169.254.169.254`), unspecified or an IPv6 form that embeds one, and connect to the address you checked while still sending the original hostname for TLS (SNI and certificate checks) and the `Host` header, so DNS can't change between the check and the connection. Set redirects to `error` or `manual`. Follow a redirect only after checking the new target the same way.
- **Report verification failures as failures.** A signature, binding or handle check that couldn't complete isn't a pass. Show "couldn't verify" separately from "verified" and "mismatch".
- **Allowlist ingress.** Accept only the hostnames and paths you serve, and test the boundary: an unknown host, a path just outside an allowed prefix, and an oversized body should all be refused.

## Hosting state

- **Re-register after a restart.** If the app keeps in-memory registrations, such as stream subscriptions or a bridge between a container and a Durable Object, they last only as long as that instance. Set them up for each new container and again whenever the Durable Object starts, and test by restarting each.
- **Expect idle rollover.** Where the host stops idle containers or rolls out a new image on the next request, the first request after idle must rebuild that state too.

## Diagnostics

- **Log structured, redacted events.** Record the operation, outcome and error code somewhere the operator can read live. Don't log raw actor DIDs or Space URIs (a Space URI embeds its owner's DID); where you need to correlate events, log a keyed digest, such as an HMAC with a secret the operator holds, instead. Never log tokens, delegation JWTs, cookies, enrollment codes or record bodies.

## Consent and least privilege

- **Show what's being granted before redirecting.** An interstitial page should name the account, the app and the exact actions, then send the person to their PDS.
- **Ask only for what the app needs.** Request read access only where the app reads private data, and `create` and `update` only on the collections it writes. Don't request `delete` by default; add it when a feature needs it and explain why.

## Account menu and listing

- **Put reconnect and sign-out in the avatar menu.** The signed-in avatar should open an accessible menu (a button with `aria-expanded`, keyboard and Escape support) showing the account handle, with a **Reconnect** action when a grant needs renewing and a separate **Sign out**. Say whether signing out also disconnects the agent.
- **Link the source from the public listing.** When the app is open source, include its public repository URL in the listing's links after the canonical website, so readers can check what the agent does.

## Live acceptance runs

- **Run a smoke check first:** health, discovery metadata and one signed-out read.
- **Use one browser tab** for the run, so cookies, OAuth state and the stream connection all belong to one session.
- **Don't deploy mid-run.** A release during the run makes failures impossible to attribute. Freeze deploys until it finishes.
- **Script the human steps.** When the run needs a person, such as Brittany approving a grant for Otto, give them the exact page, button and expected result, and never ask them to paste a secret into chat.
