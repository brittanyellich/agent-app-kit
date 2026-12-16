# Find AT Protocol tools

Start with the job the app needs to do. Looking up a record, finding examples
of a collection, and keeping an index current have different requirements.
[The AT Stack](https://atproto.com/guides/the-at-stack) is a starting map of
the protocol infrastructure.

| Job | Start here | Check before relying on it |
| --- | --- | --- |
| Find a schema to reuse | [Lexicon Garden](https://lexicon.garden/) (read-only MCP at `https://lexicon.garden/mcp`, [llms.txt](https://lexicon.garden/llms.txt)), [Lexicon Community](https://lexicon.community/), the app's source repository, and [Work with Lexicons](lexicons.md) | Confirm the exact NSID, record key, authority and referenced definitions. |
| Find other atproto apps | [atstore](https://atstore.fyi/), a directory of apps on AT Protocol | Listings are self-described. Check the app's own docs before relying on its records. |
| Inspect a public account or record | [PDSls](https://pdsls.dev/) and the [AT Protocol reads and writes guide](https://atproto.com/guides/reads-and-writes) | Read the record from its current PDS and validate it against the schema. |
| See examples of records in a collection | [Microcosm UFOs](https://ufos.microcosm.blue/) and its [API](https://ufos-api.microcosm.blue/) | Treat results as samples. A sample can be stale and coverage can be incomplete. |
| Resolve an identity or look up a public record quickly | [Microcosm Slingshot](https://slingshot.microcosm.blue/) | It is a cache. Recheck current authority before a permission-sensitive action. |
| Find references to a DID or URI | [Microcosm Constellation](https://constellation.microcosm.blue/) or [Spacedust](https://spacedust.microcosm.blue/) | Constellation indexes links. Spacedust streams link activity. Collections with no links need another source. |
| Follow changes in a public collection | [Jetstream](https://bsky.network/docs/jetstream/) | Persist your cursor, handle deletes and duplicate delivery, and plan coverage before the first cursor. Hosted historical replay and snapshots use an API key. |
| Maintain a verified mirror of selected public repos | [Tap](https://github.com/bluesky-social/indigo/tree/main/cmd/tap) | Tap verifies repository data, backfills from PDSes, and delivers events you can acknowledge. Plan how you discover and seed repos that already exist. Tap is beta and runs as a service you operate. |

Keep private Space reads on the authorized path described in
[Design data and access](access.md). A public record, timestamp, or backlink can
help find a candidate. The authority serving the protected data decides access.

## Example: find Atmosphere Groups

[Collective Social](../examples/book-club.md) looks for public
`org.atgrp.declaration/self` records. The declaration identifies the group
DID. Its profile and current join policy are in the group's meta Space. Resolve
the current Group Host and verify the declaration and readable policy there
before showing a result or attempting a join. Keep private memberships out of
the public index. [Atmosphere Groups discovery spec](https://www.atmospheregroups.org/spec/#presence--discoverability)

Try a read-only sample to check that a collection exists and see a few keys:

```sh
curl -fsS 'https://ufos-api.microcosm.blue/records?collection=org.atgrp.declaration' |
  jq '.[:3] | map({did, collection, rkey})'
```

- **Jetstream for the first preview.** A collection filter gives you a hosted
  live stream without running another service. Use UFOs for a partial
  bootstrap and add [Jetstream replay](https://bsky.network/docs/jetstream-replay/)
  if the index needs older records. Save the cursor with each committed
  update. Test that reconnecting does not restore a deleted declaration.
- **Tap for a verified repo mirror.** If you need repository verification
  and per-repo backfill, use the declaration NSID as both
  `TAP_SIGNAL_COLLECTION` and `TAP_COLLECTION_FILTERS`. Seed known group DIDs
  when needed. Ack events after writing them. Measure historical coverage
  separately from successful backfill of an individual repo.
  [Tap configuration and delivery](https://github.com/bluesky-social/indigo/blob/main/cmd/tap/README.md#network-boundary-modes)

Both paths feed the app's own index. In either case, test one pre-existing
declaration, one delete, and an update across a restart using disposable data.
