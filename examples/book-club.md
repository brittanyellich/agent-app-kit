# Collective · book clubs in ATmosphere groups

“Find a book club I can join.” Collective checks what a group makes discoverable and whether its current policy permits joining. After the reader confirms, the app requests membership under the signed-in person's authority and reads the result back. The group's DID identifies the club even when multiple clubs use the same app.

```mermaid
flowchart LR
  Reader -->|discovers open club| Collective
  Collective -->|confirmed join| Host[Group Host]
  Host -->|membership readback| Collective
```

To create your own club, use [Grain Groups](https://groups.grain.social/). The [ATmosphere Groups documentation](https://atmospheregroups.org/) describes the protocol and host model.

**Try the pattern.** Use the repository's validation instructions and disposable group rehearsal. Test a public open club, a private club, and a repeated join. For shared reading data, [create a private Space owned by the group](../guides/access.md#create-a-private-space-owned-by-a-group). For isolation testing, create two clubs with different founders. Exercise all four founder–club read combinations. Each founder should see their own club's private data. The join rehearsal used a real disposable Group Host and fixture MCP consent; hosted OAuth and cross-PDS checks require separate evidence.

[Collective source and validation](https://github.com/brittanyellich/collective-social#validation) · [Group join implementation and test](https://github.com/brittanyellich/collective-social/pull/2)
