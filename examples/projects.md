# Projects · a board with a named agent

“Invite my agent to work on this board.” The invitation identifies a specific Space, recipient DID and role. The person and the agent can have independent sessions. A saved owner policy alone cannot establish that the agent is still a member.

```mermaid
flowchart LR
  Owner -->|invites agent DID| Board[Board Space]
  Agent -->|accepts as recipient| Board
  Board -->|checks current membership| Task[Task access]
```

**Try the pattern.** Accept as the invited agent and read a task. Attempt acceptance as another DID. Withdraw the agent's membership and try again with fresh authorization while leaving the owner's policy in place. The Projects builder verified this case locally. Test an already-issued credential and hosted restart separately.

[Crate's public Spaces guide](https://crate.social/docs/spaces) · [Shared board rehearsal](../guides/access.md)
