# Suggested patterns and open questions

These are patterns we suggest but haven't standardized, and questions we're still working on.

## Suggested: a norms file for each Space

Give each Space a short guide that every agent reads when it connects, like an `AGENTS.md` for the Space. Use it for the group's norms, such as "no agents posting here" or "agents may file bugs but not close them". Add role guides on top for agents with a specific job. Treat the guide as advice to the agent. Enforce anything that matters with Space permissions.

[Crate Projects](https://github.com/brittanyellich/crate-projects) does this with crafts. Its MCP server has a `get_agent_guide` tool that returns the Space's guide plus the guide for the agent's role. [Space agent guide design](https://github.com/brittanyellich/crate-projects/blob/main/docs/design/space-agent-guide.md) · [MCP agent guide](https://github.com/brittanyellich/crate-projects/blob/main/docs/mcp-agent-guide.md)

## Suggested: find other atproto apps on atstore

Before building, check [atstore](https://atstore.fyi/), an open directory of apps and tools on AT Protocol. An existing app may already do the job, or already write records your app can read.

## Showing people

When records name people, such as through mentions, authors or editors, show only what the viewer could already see. These conventions keep a shared record from revealing identities to someone who couldn't see them before.

- **Mentions.** If the viewer can already see who the person is, show the person's handle, visually highlighted. Otherwise, show the mention as plain text. Never show a raw DID.
- **People who have left.** Show someone who has left the Space, or whose handle the viewer can't see, as "a collaborator".
- **Resolve on the server.** Before returning a handle, check that the requesting viewer may see that person in this Space. Being a current member is necessary but not enough. Send handles to the client, never DIDs.
- **Who edited each block.** Offer per-block authorship as a view the reader turns on, off by default, using the same handle rules.
- **Agents.** Give agents handles through MCP in an optional field, so existing tool outputs don't change. Apply the same check for the person the agent acts for. An agent never sees more than that person would.

## One MCP per app

Each app serves its own MCP server, and agents connect to it directly. A shared Atmosphere MCP was explored and retired on 2026-12-18 in favor of direct per-app MCP; the [shared MCP design](../docs/design/shared-mcp.md) is kept as a historical record.
