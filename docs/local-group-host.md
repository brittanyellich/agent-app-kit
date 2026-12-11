# Local Group Host

The kit's start and status output includes a `groupHost` origin. Point an app's Group Host client at that loopback HTTP origin. Use the control-only `POST /groups` fixture to seed a group and admit or remove a disposable lease member. The XRPC adapter reads the same group declaration from the PDS, public metadata from the meta Space, and both the authority membership and member confirmation from the members Space.

| GET endpoint | Parameters and result |
|---|---|
| `/xrpc/org.atgrp.internal.searchActors` | Public handle search. Send `q` and optional `limit` (1–25, default 6). Returns `{actors}` for locally seeded groups with a public declaration. The upstream method has no cursor. |
| `/xrpc/org.atgrp.internal.getGroup` | Send `group` as a DID. Signed-out callers receive DID and handle. A valid disposable session also receives public display name, join policy, and its own membership status. |
| `/xrpc/org.atgrp.internal.getActorGroups` | Send `actor` as the signed-in DID or handle, with optional `limit` (1–100, default 50) and `cursor`. Use the returned cursor on the next request. It is the last returned group DID in ascending order. |

For authenticated reads, pass a PDS access token returned by `com.atproto.server.createSession` for a leased account on this kit instance. The adapter validates the session with the local PDS and resolves its DID through the private lease broker. The control credential stays with setup and the server. The actor-groups route requires self lookups. A missing, invalid, or non-lease credential receives 401, and a request for another actor receives 403. An authorized outsider querying their own groups gets an empty list. Removing a member immediately removes the group from subsequent reads with the same session.

The reference contract comes from the pinned [Group Host internal Lexicons](https://github.com/bluesky-social/group-host/tree/92cde17506ee99e32e798d4dfea7728a12a0e5e4/lexicons/org/atgrp/internal). This local subset indexes groups seeded through the kit. Each lease supports one seeded group with an implicit authority membership and one joinable member. It uses PDS session tokens in place of hosted Group Host service JWTs and exposes no hosted OAuth flow, cross-account overlap queries, join XRPC, member directory, moderation, or group web pages. Resolution League's client can construct a `/g/` link from the result for acceptance purposes.

## Verify with existing app code

Start the kit and use the private descriptor file path printed by `kit.mjs start`. With a Collective checkout containing `src/group-directory.mjs`, run:

```sh
node examples/acceptance/group-host-test.mjs --kit "$descriptor" --collective "$collective"
```

To also run Resolution League's actual `/me/groups` and `/groups/search` routes, use its checkout with `api/src/group-directory.ts` and API dependencies installed, then run from that checkout's `api` directory. At the time of validation, the Group Host client was in the local groups worktree at `0ded4b3`.

```sh
node --import tsx "$kit/examples/acceptance/group-host-test.mjs" \
  --kit "$descriptor" --collective "$collective" --resolution-league "$league"
```

The app test injects local credentials at the existing client seam. Requests from both app clients reach the running kit via HTTP. The suite checks public search and detail, member and outsider reads, missing auth, a spoofed actor, post-removal readback, and cursor bounds. A small pagination check exercises a multi-group cursor transition, which cannot occur with the kit's one-group-per-lease fixture.
