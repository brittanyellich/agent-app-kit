# Publish an app and help people connect

Give the app one canonical landing URL. A first-time visitor should see what they can ask an agent to do, where records live, who can read them, which permissions the connection requests, and how to try one tool. For save-for-later, put “Your saves are public” next to the connect action. The optional AppView can link to this page even if it lives at another address.

## Publish a public app profile

Use the app publisher’s DID. Resolve the current `community.lexicon.app.profile` schema and its referenced definitions, populate its required fields, and put the canonical website first in `links`. Validate the record locally. Write it with `com.atproto.repo.putRecord` using the publisher’s repo, collection `community.lexicon.app.profile`, and record key `self`. Read an existing profile before editing and use its CID as the update precondition.

Read back `at://<publisher-DID>/community.lexicon.app.profile/self` and follow the first link in a signed-out browser. A directory can also publish a `community.lexicon.app.entry` pointing to the publisher DID. The publisher maintains the canonical profile. [Community app schemas](https://lexicon.community/#app)

## Edit an existing listing

For a directory that allows multiple listings per publisher, keep the selected
record URI through the edit and confirmation screens. A title change should
update the original collection and record key. Allocate a key only for a new
listing, following the destination Lexicon's key rule. Guard the write against
the revision the publisher reviewed, using a record CID or a repository commit
precondition as appropriate. If the precondition fails, reload the current
record and ask the publisher to review it again.

Rehearse with two synthetic listings under the same publisher. Sign in and
open the edit preview, then cancel it and verify that neither listing changed.
Reopen it, check the destination and selected listing, and confirm. Read the
original URI from the publisher's PDS, check the new title and CID, and verify
that the other listing and record count are unchanged. Run the same edit
against a stale revision and verify that it does not overwrite the newer
record. Check the directory readback separately when indexing is asynchronous.
OAuth consent authorizes the session. The confirmation authorizes the
particular write in this editor design.

## Add quick connect

Show the HTTPS MCP endpoint as copyable text and give manual instructions: add a remote HTTP server in the client, paste the endpoint, complete consent, then ask for a read-only tool call. For a client that supports installation links, generate its documented link from the same URL. For example, this browser JavaScript constructs a VS Code installation link:

```js
const server = { name: 'save-for-later', url: 'https://example.org/mcp' }
const installUrl = 'vscode:mcp/install?' + encodeURIComponent(JSON.stringify(server))
```

Replace the example URL with the deployed endpoint. Before labeling the button “Connect in VS Code,” open it in a clean client, verify the displayed host, authorize, and call a tool. Record the client version and result. Installing a definition and authorizing a session are separate steps. [VS Code installation URL guide](https://code.visualstudio.com/api/extension-guides/ai/mcp)

## Distribute an invitation-only app

For a fictional family photo album, deliver the landing page through the family's invitation channel and restrict access to its intended recipients. Omit the public directory record. On acceptance, verify the signed-in recipient and album, establish membership, and check access again for every album or image read. Test the copied URL as an outsider and after a member leaves. [Choose the access model](access.md)
