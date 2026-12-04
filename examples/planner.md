# Planner · a personal notebook

“Save my weekly reflection.” The destination is the owner's private notebook Space. The agent can help the owner write a reflection without turning that reflection into an independently authored agent contribution. Resolve the notebook and check the scope of the delegated session before saving.

```mermaid
flowchart LR
  Owner -->|asks| Agent -->|scoped write| Notebook[Personal notebook Space]
  Notebook -->|read same reflection| Owner
```

**Try the pattern.** Start with the public repository's template and tests. Use a disposable notebook to save one reflection and reopen it under the same identity. To check session durability, keep the original client credential, restart the broker, and force a refresh before reading again. A new login can mask a broken restore path. A disposable issuer exercises the local implementation; repeat against the intended provider before promising a session lifetime.

[Planner source](https://github.com/brittanyellich/crate-planner) · [Notebook templates](https://github.com/brittanyellich/crate-planner/tree/main/templates) · [MCP authorization walkthrough](../guides/mcp.md)
