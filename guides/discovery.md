# Publish an app and help people connect

Give the app one canonical landing URL. A first-time visitor should see what they can ask an agent to do, where records live, who can read them, which permissions the connection requests, and how to try one tool. For save-for-later, put “Your saves are public” next to the connect action. The optional AppView can link to this page even if it lives at another address.

## Publish a public app profile

Use the app publisher’s DID. Resolve the current `community.lexicon.app.profile` schema and its referenced definitions, populate its required fields, and put the canonical website first in `links`. Validate the record locally. Write it with `com.atproto.repo.putRecord` using the publisher’s repo, collection `community.lexicon.app.profile`, and record key `self`. Read an existing profile before editing and use its CID as the update precondition.

Read back `at://<publisher-DID>/community.lexicon.app.profile/self` and follow the first link in a signed-out browser. A directory can also publish a `community.lexicon.app.entry` pointing to the publisher DID. The publisher maintains the canonical profile. [Community app schemas](https://lexicon.community/#app)

## Add quick connect

Show the HTTPS MCP endpoint as copyable text and give manual instructions: add a remote HTTP server in the client, paste the endpoint, complete consent, then ask for a read-only tool call. For a client that supports installation links, generate its documented link from the same URL. For example, this browser JavaScript constructs a VS Code installation link:

```js
const server = { name: 'save-for-later', url: 'https://example.org/mcp' }
const installUrl = 'vscode:mcp/install?' + encodeURIComponent(JSON.stringify(server))
```

Replace the example URL with the deployed endpoint. Before labeling the button “Connect in VS Code,” open it in a clean client, verify the displayed host, authorize, and call a tool. Record the client version and result. Installing a definition and authorizing a session are separate steps. [VS Code installation URL guide](https://code.visualstudio.com/api/extension-guides/ai/mcp)

## Distribute an invitation-only app

For a fictional family photo album, deliver the landing page through the family's invitation channel and restrict access to its intended recipients. Omit the public directory record. On acceptance, verify the signed-in recipient and album, establish membership, and check access again for every album or image read. Test the copied URL as an outsider and after a member leaves. [Choose the access model](access.md)

### Help people find an Atmosphere Group to join

Offer a public handle search alongside the signed-in member's group picker. On a Grain Group Host, query `org.atgrp.internal.searchActors` after two characters. This typeahead includes ordinary accounts. Deduplicate candidates by DID, then call the configured host's `org.atgrp.internal.getGroup` anonymously for each. Display only confirmed group identities. Bound fan-out, debounce input, and distinguish an unavailable host from zero matches.

Build a **View group** link from the trusted host origin and its verified handle. For example, [Overcommitted on Grain](https://groups.grain.social/g/overcommitted.dev) opens the host's group page. The host handles open admission, approval requests and invite-only access. A search result proves public visibility. Use authenticated membership discovery to establish eligibility for an app invitation, then require explicit acceptance to join the app space. Test a mixed result containing a person and a group, an upstream failure, and a member who has yet to accept an app invitation.
