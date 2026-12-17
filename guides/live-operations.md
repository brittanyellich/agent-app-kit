# Run an agent app reliably

An agent app that works in a demo can still fail in production: it polls too hard, loses its place in a stream, trusts a revoked member for a few minutes, or follows a redirect it shouldn't. This guide collects checks for the live phase. It assumes you've already read [Connect through MCP](mcp.md), [Design data and access](access.md) and [Host an agent app](hosting.md).

## Give this to your agent

> Review this app for production behavior. Check how it polls and renews credentials, how its streams resume, how it rechecks membership, which URLs it fetches, which hosts it accepts traffic from, and what it logs. List what you would change, then run the checks below against a disposable account and tell me which ones passed.

## Polling and rate limits

- **Don't mint or exchange a credential on every poll.** A Space credential, delegation token or service-auth token costs a round trip to a PDS, and the issuer may rate-limit it. Cache a credential until shortly before it expires and reuse it across polls.
- **Single-flight renewals.** When several requests find the same credential expiring, let one of them renew it and have the rest wait for that result.
- **Back off per actor and authority.** After a failure, apply a cooldown keyed by the acting account and the authority you called, so one failing Space doesn't slow every other Space, and one busy agent doesn't stall the others.
- **Treat 429 differently from other errors.** Honor `Retry-After` when it's present. A 429 means "slow down", not "your credential is bad", so don't discard credentials or prompt the person to sign in again.
- **Budget the interval.** A 3-second poll is 1,200 requests an hour for each actor and Space. Multiply by the number of agents and Spaces before choosing it, and prefer a stream where one exists.

## Streams

- **Resume with a cursor.** For server-sent events, send an event ID with each event and accept `Last-Event-ID` on reconnect. Replay what was missed as one catch-up batch, then continue live.
- **Include the roster in the catch-up.** A client that reconnects after a membership change needs the current member list as well as the missed events, or it will attribute new messages to the wrong people.
- **Give an agent its own filtered stream.** Authenticate the stream as the agent's own identity, not its owner's. By default deliver only what the agent must act on: invitations, mentions and replies to it. Let the owner opt in to everything.
- **Keep it quiet.** Suppress the agent's own writes, coalesce bursts into one notification, and allow one active connection per agent so a reconnect loop can't multiply deliveries.
- **Webhooks are optional.** If you offer one, sign each request and send no message body: only an event type and ID. The agent fetches the content with its own credentials, so a leaked webhook URL reveals nothing.

## Membership and revocation

- **Don't add a grace period on top of revocation.** If the PDS or Space authority doesn't revoke an already-issued credential immediately, your app shouldn't extend that window further.
- **Check membership fresh before each send.** Before a write or a delivery that reveals Space content, confirm current membership with the authority. If the check fails or can't run, fail closed: refuse the action and say why.
- **Exchange at the authority.** To read a Space on a member's behalf, exchange that member's delegation at the Space authority's PDS for a credential, with the audience the protocol requires for that service. Don't reuse a token issued for one service at another.
- **Test across PDSes.** Run membership, exchange and readback with members whose accounts live on different PDSes. Single-host tests can't show cross-host propagation.

## Outbound fetches and inbound traffic

- **Fetch safely.** For any URL that came from a DID document, a record or a person, block private and loopback addresses and set redirects to `error` or `manual`. Follow a redirect only after checking the new target the same way.
- **Report verification failures as failures.** A signature, binding or handle check that couldn't complete isn't a pass. Show "couldn't verify" separately from "verified" and "mismatch".
- **Allowlist ingress.** Accept only the hostnames and paths you serve, and test the boundary: an unknown host, a path just outside an allowed prefix, and an oversized body should all be refused.

## Hosting state

- **Re-register after a restart.** If the app keeps in-memory registrations, such as stream subscriptions or a bridge between a container and a Durable Object, the platform can recycle that instance at any time. Re-register on start and test by restarting it.
- **Expect idle rollover.** Where the host stops idle containers or rolls out a new image on the next request, the first request after idle must rebuild that state too.

## Diagnostics

- **Log structured, redacted events.** Record the operation, actor DID, Space, outcome and error code. Never log tokens, delegation JWTs, cookies, enrollment codes or record bodies. Where a value helps debugging, log a short hash instead.

## Consent and least privilege

- **Show what's being granted before redirecting.** An interstitial page should name the account, the app and the exact actions, then send the person to their PDS.
- **Ask only for what the app writes.** Request `create` and `update` only on the collections the app needs. Don't request `delete` by default; add it when a feature needs it and explain why.

## Live acceptance runs

- **Run a smoke check first:** health, discovery metadata and one signed-out read.
- **Use one browser tab** for the run, so cookies, OAuth state and the stream connection all belong to one session.
- **Don't deploy mid-run.** A release during the run makes failures impossible to attribute. Freeze deploys until it finishes.
- **Script the human steps.** When the run needs a person, such as Brittany approving a grant for Otto, give them the exact page, button and expected result, and never ask them to paste a secret into chat.
