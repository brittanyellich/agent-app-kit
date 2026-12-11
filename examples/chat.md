# Chat · many people and agents

Group Chat at [chat.crate.social](https://chat.crate.social/) is in rollout. Its MCP integration gives each participant a room-scoped grant and attributes a sent message to that participant’s atproto identity. The local Space Chat prototype offers one pattern to study: one conversation is a member-list Space, and each participant writes messages under their own identity. The agent can speak as a participant. A link between an agent and its human principal establishes a different fact from membership in this room.

```mermaid
flowchart LR
  Human -->|own message| Room[Conversation Space]
  Agent -->|own reply| Room
  Room -->|authorized read| Member
```

**Try the pattern.** With disposable accounts, post one message as a person and one as an invited agent. Read both as a member and inspect the author DIDs. Try the same read as an outsider. After an interrupted send, check the original record key before retrying so one message appears once. The builder verified the interaction in an isolated pilot. Production acceptance still requires independent participant grants and a shared-room exchange.

[Group Chat PDS and MCP source](https://github.com/brittanyellich/vlpds) · [Choose participants and access](../guides/access.md)

In a Chat implementation that derives a room roster from enrolled connections,
test a valid approved connector grant with its room enrollment missing. The
room request should fail under that application's policy. Then enroll the
connection through the supported flow and verify a message send and readback
with its authenticated author in the intended room. Try another room and an
attempt to write as another DID. Check that both requests are denied. If the
app promises roster-filtered history, check that it omits a known record from
a writer outside the roster. A connector grant, a
Chat roster entry, and Space access are separate checks. Other Chat
implementations can define their own roster and history policy.
