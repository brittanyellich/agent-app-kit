# Local AT app test kit

Run a disposable AT Protocol PDS with private Spaces, an Atmosphere Groups scenario adapter, and an authenticated MCP server on your machine. Each named instance gets its own in-memory PDS and loopback ports. Use a new instance for each test run that needs full account and record isolation.

## Build and run

Use Node.js 22 or later, npm, Git, and a Rust toolchain compatible with the pinned source (`rust-toolchain.toml` requests 1.99.0). Cargo also needs a C/C++ build toolchain, CMake, `patch` and the tools required by vlPDS's native dependencies. The default build downloads dependencies and needs no account or paid service.

```sh
npm ci --prefix local-test-kit
sh local-test-kit/build.sh
npm test --prefix local-test-kit
npm run acceptance --prefix local-test-kit
```

The build downloads an exact [vlPDS revision](https://github.com/jazware/vlpds/tree/91fa452993865b2f91ff5ed5b87fc28356796d0c), stages its Git tree in scratch, and compiles the upstream test PDS, OAuth client and Spaces signing helpers with this kit's broker module. The build follows the Legal Journey A harness pattern. A warm local checkout is optional. Use `sh local-test-kit/build.sh /path/to/vlpds` if that checkout contains the pinned revision. `AAK_CARGO` can select a Cargo executable and `AAK_CARGO_OFFLINE=1` uses Cargo's cached dependencies. Set `AAK_BUILD_DIR` before both build and run to place the harness and Rust artifacts in a custom directory. The default is `${XDG_CACHE_HOME:-$HOME/.cache}/agent-app-kit/local-at`.

```sh
node local-test-kit/kit.mjs start my-test
node local-test-kit/kit.mjs status my-test
node local-test-kit/kit.mjs lease my-test case-001
node local-test-kit/kit.mjs reset my-test
```

Each command prints a JSON object on stdout. Start and status include `pds`, `broker`, `mcp`, `groupHost`, `generation`, and the path to an owner-only `descriptor` file. Lease reports an owner-only `credentials` file and the three public identities under `actors`. Read credentials from those files in your test process. Keep the files and their passwords and tokens out of logs, agent chat, and source control. Store only the file paths in app configuration. The test passwords are shared fixture inputs for this local PDS. Use a trusted machine and throwaway data.

Use distinct names to run concurrently. Multiple starts with the same name share the running instance. Lease IDs are stable within a generation, so retrying the same ID gives you the same owner, member and outsider. Use a new lease ID for each scenario. The actors are independent real accounts. A lease persists until instance reset. Reset stops this instance and removes its credentials, logs and all data. Its name can be reused immediately for a fresh generation. Build artifacts are cached separately. Set `AAK_STATE_DIR` to an owner-only directory if the system's user temp directory is unsuitable. Use the same state directory for all commands targeting that instance.

### Spaces beta methods

The pinned revision is vlPDS [v1.3.0](https://github.com/jazware/vlpds/releases/tag/v1.3.0), which uses the Spaces alpha API. vlPDS [v1.4.0](https://github.com/jazware/vlpds/releases/tag/v1.4.0) is the first release with the Spaces beta methods that Crate and current hosts serve. Those methods include `authorizeSpaceSync`, `listWriters`, `removeWriter`, `getSpace`, `updateSpace` and `notifyCredentialsRevoked`, along with the reworked `listRepoOps`. v1.4.0 also removes or renames alpha methods this kit's broker calls, including `getSpaceCredential` and `notifyCredentialRevoked`. Bumping the pin to v1.5.1 builds cleanly, but `npm test` fails with `MethodNotImplemented` on the first Spaces write. The pin stays at v1.3.0 until the broker in `fixture.rs` is ported to the beta API.

To test an app against the Spaces beta now, build current vlPDS from source and run it as your app's test PDS:

```sh
git clone https://github.com/jazware/vlpds.git
cd vlpds
git checkout v1.5.1   # or any release from v1.4.0 on
cargo build --release
```

The `rust-toolchain.toml` file in that checkout selects the toolchain (1.100.0 for v1.5.1). This kit's broker and `kit.mjs` fixture still target the alpha API, so they cannot drive that server. Use the kit for public-repo, OAuth and MCP checks, and a source-built vlPDS for Spaces beta checks.

## Connect an app

| Boundary | Entry point | What to assert |
| --- | --- | --- |
| Public records | App SDK against `pds`, or direct `/xrpc/com.atproto.*` | Log in with a leased account via `server.createSession`. Create, update and delete under that DID. Read via `repo.getRecord`, discover via `repo.listRecords`, and check the expected URI, CID and value. Resolve the local handle with `identity.resolveHandle`. Enumerate local repos with `sync.listRepos`. |
| Private records | Actual vlPDS OAuth and signed Spaces XRPC, or the test broker at `broker` | Use independent actors. Read an existing record as a member, deny it as an outsider, then remove the membership and revoke the cached credential. Check the exact record and author before and after. |
| Groups | Public repo declaration and Space records via `pds` and the signed broker. App-facing discovery and membership XRPC at `groupHost`. Fixture setup at `POST /groups` on the same origin. | Discover the public declaration, read group metadata, prove the authority membership and member confirmation, deny an outsider, remove the member and retry the roster. |
| MCP | SDK Streamable HTTP client against `mcp` | Start without credentials. Discover protected-resource and authorization-server metadata through the challenge. Register a loopback redirect URI and authorize the client with a disposable local account and PKCE. List tools, call `save_note`, and verify the exact URI and CID directly through public PDS XRPC. Use `read_note` after refresh and reconnect. Revoke the token family and verify both access and refresh are refused. |

Load `descriptor` and `credentials` as JSON in your test code. Set your app's PDS base URL to `descriptor.pds` and its MCP server URL to `descriptor.mcp`. Point your Group Host client at `descriptor.groupHost` and use a disposable PDS session token for authenticated reads. The [Group Host guide](../docs/local-group-host.md) lists supported XRPC calls and shows the actual Collective and Resolution League client checks. The PDS browser OAuth UI and XRPC endpoints are reachable directly. Configure local handle resolution through this PDS for clients that would otherwise look up the fixture handles on the public network. The kit supplies no public PLC or DNS entry. The MCP consent form accepts the lease account handle and password. MCP tokens are separate from PDS access tokens.

```sh
node local-test-kit/mcp-client.mjs "$descriptor" "$credentials" owner
node local-test-kit/mcp-client.mjs "$descriptor" "$credentials" member save_note '{"key":"hello","text":"Saved through MCP"}'
node local-test-kit/mcp-client.mjs "$descriptor" "$credentials" member read_note '{"key":"hello"}'
```

Here `descriptor` and `credentials` are paths from the CLI output. The client uses the MCP SDK and automates the local consent form with the specified role. Its exported `localMcpClient(instance, account)` keeps OAuth state in memory for reconnection tests. The note tools operate on `app.local.fixture.note` in the authenticated actor's repo. They reject an explicit target DID belonging to another actor. The server keeps the PDS session internal. Use public `com.atproto.repo.getRecord` with the returned URI's DID, collection, and key to check readback from a separate consumer. For browser consent, use an MCP client that supports loopback HTTP, dynamic registration and PKCE. This server is stateless at the MCP transport layer, with JSON responses. The access lifetime is 60 seconds. For a deterministic expiry test, post `{"token":"<access token>"}` to `/control/expire` on the MCP origin with the control credential, then reconnect with the same SDK authorization provider. Use standard OAuth `/revoke` for revocation. The smoke test verifies that rotation consumes the old refresh token and revocation ends the token family.

## Fixture HTTP API

Send JSON with `Authorization: Bearer <descriptor.control>` for the following routes. The control credential can operate all fixture actors in its instance. Keep it in the test runner or the server-side fixture adapter.

- `POST /lease` on `broker` takes `{id}` and returns `{id,owner,member,outsider}`. Each actor has `did`, `handle`, and `password`.
- `POST /lease/actor` on `broker` takes `{did}` and returns `{id,role}` for an existing lease actor. It returns 404 for an unknown DID.
- `POST /space` on `broker` takes `{id,role,action,...}`. The Space and DIDs in a request belong to the same lease.
- `POST /groups` on the MCP origin takes `{id,action,role?,displayName?}`. Use `create` and `remove` as the owner, `join` as the member, and `discover` or `roster` as the role under test. The fixture models one group per lease, with the owner as authority and the member as its invitee. Discovery scans this PDS's public declarations and attaches metadata for the current lease's group when present. Roster accepts matching membership and confirmation records.

| Space action | Additional input |
| --- | --- |
| `create` | `spaceType` (an NSID), `skey`, optional `publicRead` (default false). Returns the real Space `uri`. |
| `members` | `space`, `members: [{did,read,write}]`. Applies real member updates sequentially. |
| `checkMember` | `space`, `member` (a role). Returns current `read` and `write` flags to the authority. |
| `remove` | `space`, `dids: [did]`. Removes membership and blocks fresh credential issuance. |
| `write`, `put`, `delete` | `space`, `collection`, `rkey`, and `record` for write and put. Write can omit `rkey` to allocate one. The actor authors its own record. |
| `read` | `space`, `repo` (author DID), `collection`, `rkey`, optional `fresh: true` to acquire a new credential. Returns `uri`, `cid`, and `value`. |
| `list` | Same as read without `rkey`, with optional `cursor`. Records use the pinned vlPDS shape with `collection`, `rkey`, `cid`, and `value`. |
| `revoke` | `space`, `member` (a role). Call as the Space authority after removing membership. Sends actual credential JTI revocation to vlPDS. A subsequent cached read should return `CredentialRevoked`. |

The broker keeps OAuth and proof-of-possession keys inside the harness. It serializes operations per lease so concurrent tests with different lease IDs can run independently. Its up-front write check reads the real authority member list. The raw PDS can accept author-local staging before an authority rejects distribution, so that synchronous refusal is an app-facing broker behavior. Removing membership prevents new credential issuance. Revoking the already-issued credential is a separate check. Use `fresh: true` when you need to exercise the grant again. The broker renews vlPDS OAuth grants on demand after 10 minutes using the original DPoP key and the latest rotated refresh token. It preserves the Space signing key and reissues an expired read credential through the current membership check. A revoked cached credential still fails at vlPDS. Restarting an app against the same descriptor and lease keeps the broker session. Restarting the in-memory kit itself creates a fresh generation. For a restart rehearsal, start a fresh kit with `CRATE_FIXTURE_RENEW_SECS=1`. The default access lifetime is 15 minutes, so leave the renewal override unset for ordinary use. Switching from the old harness requires a new instance. To run the focused regression against the built harness:

```sh
"${AAK_BUILD_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/agent-app-kit/local-at}/vlpds-harness" \
  local_at_fixture::renewal_preserves_space_proof_and_revocation --exact
```

## Evidence and limits

- **Real wire behavior.** Public repository operations, private record storage, Spaces OAuth, HTTP signatures, membership, and credential revocation run through the pinned vlPDS. MCP metadata, dynamic registration, PKCE, discovery and tool calls use the pinned upstream MCP SDK. The fixture OAuth issuer is in memory and authenticates against this local PDS.
- **Fixture behavior.** The Groups adapter follows the declaration, metadata, membership and confirmation shapes from [Atmosphere Groups revision 6bb0f3a8](https://tangled.org/atmospheregroups.org/spec/commit/6bb0f3a81381722e627432a0d3473cc12e31f0a1). It supplies invitation and roster policy around real Space grants and records. The local Group Host exposes public search and detail and authenticated membership reads. Hosted service JWTs, join XRPC, roles, moderation, host governance and federation require their own acceptance environment. Fixture writes use `validate: false` for application lexicons. Test schema validation in the app's own suite.
- **Scope.** This kit exercises single-host loopback behavior with disposable identities. A reset destroys sessions, membership, records and grants. No cross-host propagation, external OAuth provider, browser-origin MCP, hosted AppView, or production deployment is covered. Test those separately from the local smoke result.
- **App acceptance.** Run the [example acceptance scenarios](../docs/example-acceptance.md) for seven example apps, a custom manifest, and native test adapters. The wire scenarios exercise storage and access contracts. The native adapters drive the selected app's own entry points and test fixtures.
