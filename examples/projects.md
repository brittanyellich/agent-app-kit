# Projects · a board with a named agent

“Invite my agent to work on this board.” The invitation identifies a specific Space, recipient DID and role. The person and the agent can have independent sessions. A saved owner policy alone cannot establish that the agent is still a member.

```mermaid
flowchart LR
  Owner -->|invites agent DID| Board[Board Space]
  Agent -->|accepts as recipient| Board
  Board -->|checks current membership| Task[Task access]
```

## Try the pattern

1. Create a disposable private Space and invite the agent by handle. Resolve the handle to a DID and bind acceptance to that DID, Space, and invitation. Accept with the intended agent, read the board, then try the same invite with a different DID.
2. Keep owner policy consent separate from browser sign-in and each MCP connector grant. Sign the owner out and repeat the agent's board read. Withdraw Space membership while leaving the owner policy in place, then repeat the read with an already-issued credential. Check that the app denies access using current Space membership.
3. Keep the connector's original authorization, let its short-lived access token expire, and read the same board without signing in again. Restart the service and repeat the read. Revoke the connector grant and confirm subsequent access is denied while unrelated grants stay usable.

Check the exact public OAuth metadata URLs through the deployed proxy. An app route can work locally while the proxy fails to expose its metadata. Public smoke tests cover discovery. Disposable tests cover consent, authorized reads, and revocation.

## Evidence and limits

The standalone app ships with owner invitation controls and an MCP endpoint. Its disposable tests cover browser session recovery after refresh and restart, owner sign-out, membership withdrawal, and connector revocation. The installed Codex client also renewed after an actual five-minute access-token expiry in a local disposable fixture. The app is configured for a seven-day browser session and up to 30 days of MCP renewal. Effective limits depend on the upstream issuer. Authenticated production renewal across those windows remains unverified.

From the Projects checkout, run `cargo test --locked --bin crate-projects projects` for the application fixtures and `node --test tests/projects-policy-worker.mjs` for Worker routing and grant storage.

[Projects source](https://github.com/brittanyellich/crate-projects) · [Projects app](https://project.crate.social/) · [Projects integration guide](https://github.com/brittanyellich/crate-projects/blob/main/docs/building-with-spaces.md) · [Shared board rehearsal](../guides/access.md)
