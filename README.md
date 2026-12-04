# Agent App Kit

> Read this kit and help me design my app. Ask me what you need to know before choosing where the data lives or whose identity writes it.

## Understand an agent app

An **agent app** is an app whose capabilities a person can use through an agent. In this kit, atproto holds the app data. A Lexicon describes the shape and meaning of a record. A Model Context Protocol (MCP) server gives an agent tools to work with those records. An optional AppView reads records and presents them to people.

```mermaid
flowchart LR
  Person -->|asks| Agent
  Agent -->|calls a tool| MCP[MCP server]
  MCP -->|authorized operation| Data[atproto repo or Space]
  Data -->|records visible to the reader| View[Optional AppView]
  View -->|shows result| Person
```

The public reference app is [Tabhoard](https://tabhoard.at/). Ask an agent to save an article and a book. Each save can use the vocabulary of an existing app. A single page can read both kinds of record. [Follow the two saves](guides/public-saves.md).

## Build an agent app

**Tell me one thing someone should be able to do with this app.** If you're the agent reading this, start there. Ask who may discover the app, who may read and write that item, and whose identity acts. Wait for answers before choosing storage. Then describe one action from intent to readback, name the permissions it needs, and use the relevant guides below.

| When you need to… | Read |
| --- | --- |
| Choose public records or a Space and identify participants | [Design data and access](guides/access.md) |
| Model an action using existing apps' records | [Trace a public save](guides/public-saves.md) |
| Define, validate, publish, and resolve a record schema | [Work with Lexicons](guides/lexicons.md) |
| Give an agent a tool and authorize a write | [Connect through MCP](guides/mcp.md) |
| Keep an app or agent connected across token expiry and restarts | [Choose OAuth session lifetimes](guides/mcp.md#choose-oauth-session-lifetimes) |
| Give people a view, list a public app, or distribute a private one | [Publish and connect](guides/discovery.md) |
| Reuse an existing Crate workflow for identity, Spaces, groups, or publishing | [Crate skills and when to use them](guides/crate-skills.md) |
| Deploy on your preferred host or follow the Cloudflare example | [Host an agent app](guides/hosting.md) |

## Examples by app

Start with the row that matches the action you want an agent to take. The case studies explain the data model, trace one operation, and identify a check you can repeat.

| App | Pattern to borrow | Public source |
| --- | --- | --- |
| [Tabhoard](guides/public-saves.md) · building | Combine public saves from two native collections in one view | [tabhoard](https://github.com/brittanyellich/tabhoard) · [landing page](https://tabhoard.at/) |
| [Planner](examples/planner.md) | Let a person use an agent in their private notebook | [crate-planner](https://github.com/brittanyellich/crate-planner) |
| [Projects](examples/projects.md) | Invite a distinct agent identity to a shared board | [Public Spaces guide](https://crate.social/docs/spaces) · standalone source link pending |
| [Chat](examples/chat.md) · building | Attribute human and agent messages in a member-only conversation | [Group Chat PDS and MCP integration](https://github.com/brittanyellich/vlpds) |
| [Collective book clubs](examples/book-club.md) | Scope a shared reading app to a group | [collective-social](https://github.com/brittanyellich/collective-social) |
| [Family photos](examples/family-photos.md) · fictional | Distribute an app by invitation and protect original media | Design exercise |
