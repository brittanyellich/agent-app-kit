# Suggested patterns and open questions

These are patterns we suggest but haven't standardized, and questions we're still working on.

## Suggested: a norms file for each Space

Give each Space a short guide that every agent reads when it connects, like an `AGENTS.md` for the Space. Use it for the group's norms, such as "no agents posting here" or "agents may file bugs but not close them". Add role guides on top for agents with a specific job. Treat the guide as advice to the agent. Enforce anything that matters with Space permissions.

[Crate Projects](https://github.com/brittanyellich/crate-projects) does this with crafts. Its MCP server has a `get_agent_guide` tool that returns the Space's guide plus the guide for the agent's role. [Space agent guide design](https://github.com/brittanyellich/crate-projects/blob/main/docs/design/space-agent-guide.md) · [MCP agent guide](https://github.com/brittanyellich/crate-projects/blob/main/docs/mcp-agent-guide.md)

## Suggested: find other atproto apps on atstore

Before building, check [atstore](https://atstore.fyi/), an open directory of apps and tools on AT Protocol. An existing app may already do the job, or already write records your app can read.

## Showing people

When records name people, such as through mentions, authors or editors, show only what the viewer could already see. These are display rules only. Mention facets and author fields still store DIDs, and anyone who can read the record can see them over XRPC or MCP. Don't rely on these rules to hide who someone is from people who can read the record.

- **Mentions.** If the viewer can already see who the person is, show the person's handle, visually highlighted. Otherwise, show the mention as plain text: the text the author typed, which is already in the record, with no link, highlight, tooltip or hidden DID. Don't add anything the author didn't write. Never show a raw DID.
- **People who have left.** In author and editor fields, show someone who has left the Space, or whose handle the viewer can't see, as "a collaborator". Mentions follow the rule above instead. Use that same placeholder for everyone, with no numbering such as "collaborator 2", so placeholders can't be told apart or matched across records.
- **Resolve on the server.** Before returning a handle, check that the requesting viewer may see that person in this Space. Being a current member is necessary but not enough. Send handles to the client, never DIDs. Key any handle cache per viewer and per Space, never skip the check on a cache hit, and drop cached entries when membership or visibility changes.
- **Who edited each block.** Offer per-block authorship as a view the reader turns on, off by default, using the same handle rules.
- **Agents.** Give agents handles through MCP in an optional field, so existing tool outputs don't change. The field follows the visibility of the account the agent acts for and never contains DIDs. Through this field, an agent never sees more than that person would. Tools that return raw records still carry the stored DIDs, as noted above.

## One MCP per app

Each app serves its own MCP server, and agents connect to it directly. A shared Atmosphere MCP was explored and retired on 2026-12-18 in favor of direct per-app MCP; the [shared MCP design](../docs/design/shared-mcp.md) is kept as a historical record.
