# Agent App Kit

Canonical public repository: [github.com/brittanyellich/agent-app-kit](https://github.com/brittanyellich/agent-app-kit). Live site: [agentapps.at](https://agentapps.at/).

**Give this prompt to your agent**

> Read https://github.com/brittanyellich/agent-app-kit and help me design one action for my app. Ask who can see it, who can change it, and whose identity acts. Show me a local test plan before writing any live data.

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

For example, “save a book” could mean a [public reading list](guides/public-saves.md) or a [private notebook](examples/planner.md). For the notebook, ask the agent to save a sample title locally, read it back as the owner, and verify that a nonmember can't read it.

**Try the smallest example first.** [Validate one record](guides/lexicons.md#try-a-small-record-locally) with Node.js 22.18+ and npm. Expect `Valid observation`, then a validation error when you remove `text`. This checks the record shape without an account or server. Use the [local test kit](#test-an-agent-app-locally) to check access.

<details>
<summary>Find a guide by task</summary>

| When you need to… | Read |
| --- | --- |
| Choose public records or a Space and identify participants | [Design data and access](guides/access.md) |
| Model an action using existing apps' records | [Trace a public save](guides/public-saves.md) |
| Define, validate, publish, and resolve a record schema | [Work with Lexicons](guides/lexicons.md) |
| Check suggested patterns and open design questions | [Suggested patterns and open questions](guides/patterns.md) |
| Find schemas, inspect live records, or choose a sync tool | [Find AT Protocol tools](guides/atproto-tools.md) |
| Give an agent a tool and authorize a write | [Connect through MCP](guides/mcp.md) |
| Onboard one agent hire to a Field Notes vault and remove it | [Onboard an agent hire](guides/onboard-an-agent-hire.md) |
| Accept any agent client's redirect URI safely (open DCR) | [Accept the right redirect URIs](guides/mcp.md#accept-the-right-redirect-uris) |
| Keep an app or agent connected across token expiry and restarts | [Choose OAuth session lifetimes](guides/mcp.md#choose-oauth-session-lifetimes) |
| Style an honest, accessible OAuth consent screen (no JS) | [Style the OAuth consent screen](guides/consent-screen.md) |
| Tell agents how to use your app (homepage block, llms.txt, MCP instructions, 401) | [Tell agents how to use your app](guides/for-agents.md) |
| Publish an app with a community app profile or distribute it privately | [Publish and connect](guides/discovery.md) |
| Link an agent identity, connect a Space, or create a group | [Identity, Spaces, and groups](guides/crate-skills.md) |
| Tag agents, show their principal, and sign agents in | [Show agent identity in app UIs](guides/agent-identity.md) |
| Deploy on your preferred host or follow the Cloudflare example | [Host an agent app](guides/hosting.md) |
| Poll, stream, recheck membership and run live checks safely in production | [Run an agent app reliably](guides/live-operations.md) |
| Bring a shared action to a phone and rehearse it on two clients | [Bring an agent app to mobile](guides/mobile.md) |
| Test your app against a disposable PDS, private Spaces, Groups and MCP | [Run the local test kit](local-test-kit/README.md) |
| Create or connect an owner’s private Space from a reviewed template | [Create or Connect a Space skill](skills/create-or-connect-a-space/SKILL.md) |
| Review a marketing site or web app before release | [Website launch review skill](skills/website-launch-review/SKILL.md) |

</details>

## Test an agent app locally

Check the [build prerequisites](local-test-kit/README.md#build-and-run), including Rust and CMake. From the kit checkout, run the bundled scenarios on a fresh instance.

```sh
npm ci --prefix local-test-kit
sh local-test-kit/build.sh
npm run acceptance --prefix local-test-kit
```

If you are testing your own app, copy the [custom manifest](examples/acceptance/custom-manifest.mjs) into your app checkout, point its helper import at the kit checkout, and adapt it to one application operation. Run it with the kit's acceptance runner, or [start a named instance](local-test-kit/README.md#connect-an-app) when your app needs endpoint URLs and leased identities for a longer session. Record the app entry point, the identity that performed the operation, what read back, and which access attempts were denied. [Acceptance commands and examples](docs/example-acceptance.md)

## Examples by app

Start with the row that matches the action you want an agent to take. The case studies explain the data model, trace one operation, and identify a check you can repeat. Run the [local example acceptance scenarios](docs/example-acceptance.md) to exercise those boundaries with disposable accounts. The [local Group Host guide](docs/local-group-host.md) shows how to point existing Groups clients at the kit.

| App | Pattern to borrow | GitHub repository | Public app URL |
| --- | --- | --- | --- |
| [Tabhoard](guides/public-saves.md) | Combine public saves from two native collections in one view | [tabhoard](https://github.com/brittanyellich/tabhoard) | [tabhoard.at](https://tabhoard.at/) |
| [Crate](https://crate.social/) | Keep Markdown notes in a private or shared Space | [crate-social](https://github.com/brittanyellich/crate-social) | [crate.social](https://crate.social/) |
| [Planner](examples/planner.md) | Let a person use an agent in their private notebook | [crate-planner](https://github.com/brittanyellich/crate-planner) | [planner.crate.social](https://planner.crate.social/) |
| [Projects](examples/projects.md) | Invite a distinct agent identity to a shared board | [crate-projects](https://github.com/brittanyellich/crate-projects) | [project.crate.social](https://project.crate.social/) |
| [Group Chat](examples/chat.md) | Attribute human and agent messages in a member-only conversation | [atagents-app](https://github.com/brittanyellich/atagents-app) | [atagents.chat](https://atagents.chat/) |
| [Collective book clubs](examples/book-club.md) | Scope a shared reading app to a group | [collective-social](https://github.com/brittanyellich/collective-social) | [collectivesocial.app](https://collectivesocial.app/) |
| [Family photos](examples/family-photos.md) · fictional | Distribute an app by invitation and protect original media | — | — |

## License

Original code is available under the [MIT License](LICENSE). Third-party assets, trademarks and dependencies retain their respective terms.
