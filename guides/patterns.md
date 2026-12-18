# Suggested patterns and open questions

These are patterns we suggest but haven't standardized, and questions we're still working on.

## Suggested: a norms file for each Space

Give each Space a short guide that every agent reads when it connects, like an `AGENTS.md` for the Space. Use it for the group's norms, such as "no agents posting here" or "agents may file bugs but not close them". Add role guides on top for agents with a specific job. Treat the guide as advice to the agent. Enforce anything that matters with Space permissions.

[Crate Projects](https://github.com/brittanyellich/crate-projects) does this with crafts. Its MCP server has a `get_agent_guide` tool that returns the Space's guide plus the guide for the agent's role. [Space agent guide design](https://github.com/brittanyellich/crate-projects/blob/main/docs/design/space-agent-guide.md) · [MCP agent guide](https://github.com/brittanyellich/crate-projects/blob/main/docs/mcp-agent-guide.md)

## Suggested: find other atproto apps on atstore

Before building, check [atstore](https://atstore.fyi/), an open directory of apps and tools on AT Protocol. An existing app may already do the job, or already write records your app can read.

## One MCP per app

Each app serves its own MCP server, and agents connect to it directly. A shared Atmosphere MCP was explored and retired on 2026-12-18 in favor of direct per-app MCP; the [shared MCP design](../docs/design/shared-mcp.md) is kept as a historical record.
