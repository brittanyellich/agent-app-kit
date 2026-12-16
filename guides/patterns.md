# Suggested patterns and open questions

These are patterns we suggest but haven't standardized, and questions we're still working on.

## Suggested: a norms file for each Space

Give each Space a short guide that every agent reads when it connects, like an `AGENTS.md` for the Space. Use it for the group's norms, such as "no agents posting here" or "agents may file bugs but not close them". Add role guides on top for agents with a specific job. Treat the guide as advice to the agent. Enforce anything that matters with Space permissions.

[Crate Projects](https://github.com/brittanyellich/crate-projects) does this with crafts. Its MCP server has a `get_agent_guide` tool that returns the Space's guide plus the guide for the agent's role. [Space agent guide design](https://github.com/brittanyellich/crate-projects/blob/main/docs/design/space-agent-guide.md) · [MCP agent guide](https://github.com/brittanyellich/crate-projects/blob/main/docs/mcp-agent-guide.md)

## Suggested: find other atproto apps on atstore

Before building, check [atstore](https://atstore.fyi/), an open directory of apps and tools on AT Protocol. An existing app may already do the job, or already write records your app can read.

## Open question: one MCP per app or one shared Atmosphere MCP

We aren't sure yet about one MCP per app or one shared Atmosphere MCP. We're actively researching it and happy to hear other ideas.
