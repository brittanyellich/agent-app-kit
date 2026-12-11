# Acceptance scenarios for agent apps

Run the wire scenarios against a dedicated local kit instance. They use real repo and Space record operations. Native adapters run tests from the actual app checkout and can have different service boundaries. A pass in one mode records evidence for that mode.

After [building the kit](../local-test-kit/README.md#build-and-run), use the `local` mode to start a fresh instance and reset it when the run finishes.

```sh
npm run acceptance --prefix local-test-kit
npm run acceptance --prefix local-test-kit -- projects
node examples/acceptance/run.mjs local --manifest examples/acceptance/custom-manifest.mjs
```

Use `wire` when your app and the acceptance runner need to share an instance you manage.

```sh
descriptor=$(node local-test-kit/kit.mjs start app-examples |
  node -pe 'JSON.parse(require("node:fs").readFileSync(0, "utf8")).descriptor')
node examples/acceptance/run.mjs wire --kit "$descriptor"
node examples/acceptance/run.mjs wire projects --kit "$descriptor"
node examples/acceptance/run.mjs wire --manifest examples/acceptance/custom-manifest.mjs --kit "$descriptor"
node local-test-kit/kit.mjs reset app-examples
```

Use the kit's setup instructions before starting the instance. The descriptor contains a local control credential. Each scenario leases three distinct disposable DIDs and can be repeated without reusing records or memberships. Reset the dedicated instance after the exercise. The runner rejects off-machine descriptor origins and disables redirects on its fixture requests.

## Specifications

| Example | Given and when | Required readback and denial | Evidence boundary and remaining prerequisites |
|---|---|---|---|
| [Tabhoard](../guides/public-saves.md) | A signed-in reader saves a URL card and a Want to Read book in their public repo. A second actor attempts to write to that repo before the reader does. | The unauthorized write is denied. A signed-out reader retrieves both records by author, collection and key, then finds each in its collection listing with the same URI and CID. | Wire uses native-shaped records and direct PDS XRPC. Tabhoard's native suite runs the actual app and local PDS through MCP OAuth, retries, duplicate handling and the signed-out combined AppView. Upstream Semble/BookHive validation requires the pinned checkouts listed by the app. Live readback through those native AppViews requires disposable authorized accounts. |
| [Planner](../examples/planner.md) | The owner writes a weekly reflection in a personal notebook. The stored record belongs to the owner even when the tool acts under delegated authority. | The owner reads back the same reflection and author. An outsider cannot read it or add another reflection. | Wire uses the Planner reflection shape and a local Space. The native app exercises the reflection and renewal paths with its own fixtures. Provider acceptance requires an enrolled disposable notebook and reuse of the original MCP connection after service restart and upstream refresh. |
| [Projects](../examples/projects.md) | A board owner grants the intended agent DID read-only membership. They later withdraw membership and explicitly revoke its previously issued record-read credential. | Before and after the grant, read the same existing board event. The member can read after the grant and cannot write. An outsider is denied. The same member read is denied after removal and revocation, and the owner's event remains intact. | Wire provisions the membership directly. Native app tests cover invitation and MCP grant semantics, and Worker tests cover policy persistence and independent grants. Repeat with a real invitation and independent connector sessions for hosted acceptance. |
| [Group Chat](../examples/chat.md) | A human and an agent with independent memberships send a message and reply in one room. Recovery after an uncertain send begins with the original key. | Each participant reads the other's content and independently authored record URI. The retry lookup resolves the original CID and the agent's message listing has one entry. An outsider cannot read either message or send in the room. | Wire uses the Space Chat prototype's draft Lexicon. Native adapter runs prototype delivery, membership and transcript code. Rollout acceptance requires the actual Group Chat client and MCP service, separate approved room-scoped grants, and a shared-room exchange. |
| [Collective](../examples/book-club.md) | A reader discovers a listed club, accepts its fixture invitation twice and later loses membership. Two distinct founders have private club Spaces with different agendas under the same key. Both agendas refer to a public BookHive record. | The roster contains one matching authority membership and joining DID confirmation. An outsider and the removed member cannot read the roster. Each founder reads their own agenda with the expected content, URI and CID. Both cross-club requests are denied. | Wire uses the kit's local group policy adapter with PDS-backed membership records, member-bound Spaces and a public book reference. Collective's native Worker tests exercise join consent, public discovery, group policies and readback with app fixtures. Its real directory client also reads PDS-backed memberships from the local Group Host adapter. Hosted service authentication and join still need separate acceptance. |
| [Family Photos](../examples/family-photos.md) | A selected relative receives album read access. An outsider has the same direct landing, thumbnail and original routes. The relative later loses membership and the issued read credential. | Only the intended DID can redeem the invite, and replay is rejected. Each route is accessible to the relative during membership. Each rejects the outsider and the removed relative without returning media bytes. Responses use `private, no-store`. | Fictional in-process media handler checks real Space access on each route. A real product must authenticate the route caller, keep durable invite state, protect the origin and verify CDN cache behavior. Revocation cannot recall bytes a client already downloaded. |
| [Resolution League](https://github.com/israataha/resolution-league) | The same member writes a personal goal and a separate shared goal at the same key in the league. | The member reads back the personal goal. The league owner reads the shared goal and cannot read the private goal. An outsider cannot read the shared goal. | Wire exercises separate Space policies and native goal shape. Native scripts run actual API routes with a simulated PDS and local database. Verify real OAuth, league authority and cross-PDS sharing with disposable accounts before hosted use. |

The wire path sets `validate: false` for app collections that the local PDS does not resolve. These checks assert exact stored values and storage access. Run the app's native schema and OAuth tests for those guarantees. The broker fixture acts for pre-enrolled disposable identities and checks current membership before forwarding member-only writes. Browser consent is covered by the app-native suites where listed.

## Exercise Space renewal and discovery separately

For a browser app backed by a separate Space broker, keep the existing browser
cookie and connector session. Force the broker's upstream OAuth grant across
its renewal threshold and verify the browser session separately. A working
browser session can outlast the broker grant. With a renewable fixture, perform
two consecutive renewals using the original DPoP key. Lower the fixture's
renewal interval or advance its test clock. Assert that the key stays the
same, the second refresh uses the first response's replacement, and replay
of the old refresh token fails. Compare credentials inside the test and keep
their values out of logs. If the cached signed Space credential
expires, verify that a newly issued credential can read the same record.
Restart the application and browser without signing in again. Remove the
member, exercise fresh access and any previously issued read credential, and
verify that subsequent reads are denied after the relevant revocation. Check
the original record as the owner throughout. In the pinned local build,
membership removal alone left an already-issued credential usable. After
explicit revocation, check both the cached credential and fresh access.

Check which fixture build you are running. The original broker fixture used
short-lived test grants. The Crate app's patched fixture renews the broker
grant and can replace expired signed Space credentials. Its native acceptance restarts the Crate service and browser, keeps the kit running, and
checks browser and MCP access after membership removal. Use separate checks
for token rotation and replay, broker restart, and hosted OAuth.
[Broker fixture](../local-test-kit/README.md)

For discovery, use a read-only invitee who has never written to the Space.
Verify direct read access to a known record separately from whether the Space
appears in the directory. Call `listSpaces` as that invitee and compare its result with an authorized
read by known Space URI. In the pinned PDS used for the Crate rehearsal,
`listSpaces` enumerated Spaces the caller had written to, omitting the
read-only invitee's Space.
Crate's local directory tracks app-created Spaces and checks current
membership. When an app uses both group membership and named invitations
for discovery, give a disposable actor two distinct entries, one from each
source. Compare visible entries through the browser or HTTP route and the
MCP tool using the same actor. Remove group membership while keeping the
separate app grant active. Check that the group-derived entry disappears on
both surfaces and that the invitation remains visible. Revoke the named
invitation and check that its entry disappears from both surfaces as well.

Before removal, use a fresh signed Space read for each authorized target to
verify content, record URI, author DID, and CID. After each change, check
discovery and direct read access independently against the remaining
permissions. Also verify that an outsider sees no protected entries and
cannot read their records. A local session and URI mapping can exercise these checks.
Hosted method-bound service JWTs and beta Space credential issuance require
separate acceptance.

## Rehearse a write with an uncertain outcome

Use a fictional journal entry and disposable accounts. Let the PDS commit the
write, then suppress acknowledgment and readback. Restart only the app. Verify
that content reads for the pending entry remain blocked while an authorized
operator can see the record key, operation, and pending status without
seeing its content.

Record a retry attempt durably before making another remote call. Inject a
failure in that audit write and assert from the test proxy or call counter
that no retry call reaches the PDS.
Then retry using the original immutable record key. Once readback is restored,
verify the exact signed record before allowing content reads again. Independently
list the publisher's records and confirm that the entry appears once.

This exercise covers one app process at a time, with the PDS and broker
running throughout. Test hosted authorization, concurrent app processes, and
PDS or broker restart separately.

## Run an app's own tests

```sh
node examples/acceptance/run.mjs list
node examples/acceptance/run.mjs native tabhoard --source /path/to/tabhoard
node examples/acceptance/run.mjs native planner --source /path/to/crate-planner
node examples/acceptance/run.mjs native projects --source /path/to/crate-projects
node examples/acceptance/run.mjs native group-chat --source /path/to/space-chat
node examples/acceptance/run.mjs native collective --source /path/to/collective-social
node examples/acceptance/run.mjs native resolution-league --source /path/to/resolution-league
```

Use the Space Chat checkout that contains the three prototype test modules in the manifest. Use a supported Node version with each checkout's pinned dependencies installed where its tests require them. Planner and Projects require Rust and Cargo on PATH. Resolution League needs Node's SQLite support and the API dependencies. Check each app's setup instructions before running its adapter. Native adapters execute code from the supplied checkout.

For Planner's process restart check, run `cargo test --locked durable_weekly_restarts_app_and_chromium -- --ignored` in its checkout. It needs OpenSSL, Node, Playwright and Chromium. Set `PLANNER_PLAYWRIGHT_MODULE` and `PLANNER_CHROME_PATH` if the defaults cannot resolve those installations. The test keeps the original browser connection, forces access expiry and verifies saved reflection readback after restarting both processes.

## Browser acceptance on upstream PR branches

These checks were verified against open upstream PRs. Use the PR head to
reproduce them and check the PR status before expecting them on the default
branch or in a release.

**Publisher.** In the Agent App Site PR checkout, run:

```sh
npm ci
VLPDS_BIN=/absolute/path/to/vlpds npm run check:publisher-oauth
```

Set `CHROME_BIN` if Chrome is outside the default macOS location, and leave
loopback port 18776 free. The test uses the browser OAuth SDK and writes to a
disposable PDS. It substitutes handle and DID discovery for the fixture
account and allows a local HTTP issuer. It checks OAuth consent and return to
the editor, absence of a new app listing before confirmation, and readback
of the confirmed batch with the imported AT Store URI preserved. Hosted
identity discovery, client metadata, and directory indexing require their
own checks. [Agent App Site PR #17](https://github.com/bluesky-social/agent-app-site/pull/17)

For a browser flow that binds its OAuth transaction to a cookie, start a
fresh consent attempt and deliver the callback without that cookie. Assert
that the app rejects it and creates no signed-in session. Use a separate
attempt with the original cookie to establish the positive case.

For an app that persists OAuth sessions, sign in with a disposable account
and force the access token to expire. Restart the browser with the same
profile and restart the app with its encrypted session store. Without signing
in again, perform an authorized operation. Assert at the issuer that the app
made a successful refresh request at the original disposable issuer's token
endpoint, then verify readback from the PDS as the original DID. Keep cookies and token values out of the
test output. These checks can use synthetic identity resolution and a
loopback HTTP issuer. Repeat against the hosted issuer to establish hosted
behavior.

**Group Chat.** In the vlPDS PR checkout, install the UI dependencies, build
the UI, and make Playwright Chromium available. From the repository root, run:

```sh
cargo test --locked --test all browser_room_list_opens_private_thread_for_admitted_humans -- --ignored
```

The browser confirms the human send before the signed MCP client reads its
text and human DID in room history. The test waits for a successful MCP reply
receipt attributed to the agent DID, then reloads the browser and checks that
the reply text and agent attribution appear on the same message row. This
exercises the local shared-room implementation and its test grants. Hosted
OAuth and rollout acceptance require a separate run.
[vlPDS Chat PR #133](https://github.com/brittanyellich/vlpds/pull/133)

## Native validation record

| App source revision | Result |
|---|---|
| Tabhoard `32d72fd` | All 9 passed with the pinned Semble and BookHive validators enabled. |
| Planner `7d65d9a` | 80 passed in the default suite. The opt-in durable reflection test also passed after restarting the app and Chrome. Six other browser fixtures were outside this run. |
| Projects `2316b01` | 25 Rust and 7 Worker tests passed. The opt-in personal owner login test also passed. The remaining ignored entry is the child process started by a restart fixture. |
| Space Chat prototype `b011de6` | All 16 selected delivery, membership and transcript tests passed. |
| Collective `2f18a5a` | All 53 tests passed. |
| Resolution League `a6b4698` | Records, leagues and goals scripts passed, including injected failure recovery. |

For live local Group Host requests from app code, see [Local Group Host](local-group-host.md).

## Add your own app

Copy [the Garden Journal manifest](../examples/acceptance/custom-manifest.mjs) and change the ID, collection, operation and actors. Pass it with `--manifest`. When keeping the manifest in a separate app checkout, update its `kit-client.mjs` import to the kit checkout. Set `kit` to the absolute path of that checkout and run from your app checkout.

```sh
node "$kit/examples/acceptance/run.mjs" local --manifest ./acceptance.mjs
```

Each manifest entry exports an ID and an async `wire(fixture)` callback. A native adapter can also register an array of explicit `{command, args, cwd?}` steps, with `cwd` relative to the supplied checkout. The runner executes steps without a shell.

Pick an operation with a stable key, record the expected author and content, read through the intended consumer and assert the exact URI and CID. For public operations use the PDS XRPC client in [kit-client.mjs](../examples/acceptance/kit-client.mjs). For private operations use the Space helpers and add an unauthorized read against a record already known to exist. Grant the minimum permissions the operation needs, then repeat the same request after removal and credential revocation. Add a native adapter when the app has its own consent, tool, index or rendering code to verify. For an app with another service boundary, implement that adapter against the disposable origins and document how it authenticates its actors.
