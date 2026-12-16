# Design: a shared Atmosphere MCP

Status: proposal, revision 2 (after the Projects review, plus the two-mode identity model). No code yet. First target: Crate Projects.

## Goal

An agent installs one MCP server, signs in once, and works in any Space it belongs to. Projects boards come first, with the same abilities the agent has today through `https://project.crate.social/mcp`.

It also works on the person's own records in personal-data apps such as TabHoard, writing to the person's own repo (section 6).

The per-app MCP servers keep running. Both paths read and write the same records in the same Spaces, so an agent on the shared MCP and an agent on the Projects MCP can work the same board at the same time.

### Non-goals

- Replacing per-app MCP servers or moving app logic into the shared MCP.
- A new permission system. Space membership and app checks stay where they are.
- Public-repo apps without Spaces. They can come later through the same generic record tools.

## Terms

- **Shared MCP:** the generic Atmosphere MCP server in this doc.
- **App API:** the HTTP API an app already serves for its web view. The kit rule is that the API and the app's MCP offer the same actions ([Connect through MCP](../../guides/mcp.md)).
- **Guide pointer:** a small record in a Space that names the app and its actions (section 1).
- **Declared action:** an app API operation listed in the guide pointer and exposed as a tool. A **query** action only reads. A **write** action returns records for the shared MCP to write.
- **App-ruled collection:** a collection whose records only make sense through an app's rules. In Projects, that is the event log.

## How Projects stores data

These facts drive the design:

- Projects has one data collection, `social.crate.projects.event`, an event log with rkey `<board>-<revision>`. There is also a `catalog` record in the authority's repo. There is no board record.
- A board is the result of replaying the whole log through Projects' rules. Hosted Projects replays every event through the same store code that its MCP uses, and takes the author from the repo the event lives in.
- `social.crate.projects.member`, `.invitation` and `.invitationAcceptance` are membership records. A member's role comes from these combined with the owner, admin records and the legacy roster, not from one raw record.
- `social.crate.projects.craft` is only a shape. Crafts are saved as events.
- Every record is written into the acting user's own repo through that user's OAuth session. Projects has no service identity in the Space.

As a result, a generic record read can't show a board, and a generic write can't follow the rules.

## 1. Space guide: an owner-written pointer plus a guide query

Projects already has a per-Space guide built from crafts: the reserved `agent-guide` craft, `agent-role-<role>` crafts, and the `get_agent_guide` tool ([Projects design](https://github.com/brittanyellich/crate-projects/blob/main/docs/design/space-agent-guide.md)). The shared MCP needs to find that guide, and the app's actions, without knowing the app.

### Guide pointer record

A record type, working name `at.agentapps.space.guide`, with rkey `self`. It lives **in the Space authority's repo** and is written once by the owner, at setup or on an "Enable agents" step. It changes rarely.

| Field | Content |
| --- | --- |
| `app` | The app's DID, service id and origin, for example `did:web:project.crate.social`, `#crate_projects` and `https://project.crate.social`. The DID document's service entry must point at the origin. |
| `lexicons` | NSIDs the Space uses, each marked `generic` or `app-ruled`. For Projects, `social.crate.projects.event` is `app-ruled`. |
| `actions` | Declared actions (section 4): `name`, `kind` (`query` or `write`), `lxm`, `endpoint` (on the app's origin) and `description`. |
| `guideAction` | Required. The name of the guide query action, for example `get_agent_guide`. |
| `allowPersonMode` | Optional. Defaults to `false` when any listed lexicon is `app-ruled`, and `true` otherwise. `false` forbids `person` mode in this Space (section 6). An app that wants members' own voice in an app-ruled Space, such as Collective, sets `true`. |
| `actAs` | The app's **default** mode, `agent` or `person`, per Space or per collection. The person can override it (section 6). |
| `updatedAt` | For caching. |

The shared MCP ignores a guide pointer that isn't in the authority's repo. A member can't add one.

### Guide content

The guide text is served by a declared query action. In Projects, that is the existing `get_agent_guide`. Crafts stay the only source of the guide, and its `revision` is the craft version. Nothing is copied, so nothing drifts, and an admin saving a guide craft doesn't need to write the owner's repo.

The pointer can also be extended with optional `purpose`, `norms` and `skills` fields for apps without a guide query. The guide query wins when both exist.

## 2. Generic tools

| Tool | Does |
| --- | --- |
| `whoami` | The agent's own DID and handle, its linked person, the person's account if the agent holds a grant on it, and the scopes in each grant. Handles the "not linked" and "person left" cases (section 3). |
| `list_spaces` | Spaces the agent belongs to: Space URI, type, authority, app (from the guide pointer), and the agent's role. |
| `get_space_guide({space, role?})` | Calls the app's guide query action and returns its result. Same shape as Projects' `get_agent_guide`. |
| `list_actions({space})` | The declared actions for that Space. |
| `call_action({space, action, input})` | A stable way to call any declared action (section 4). |
| `list_records`, `get_record` | Raw reads. On app-ruled collections, these are for debugging only. |
| `put_record`, `delete_record` | Raw writes, only for collections the guide marks `generic`. |

**Validation.** Before any write, the shared MCP resolves the collection's lexicon through Lexicon Garden (`resolve_lexicon`, read-only, no sign-in) and validates the record. It caches by NSID and CID. If the NSID doesn't resolve, the write is refused. The PDS and the app still validate. Lexicon Garden is a convenience, not the authority.

## 3. Roles and context

For each Space, the shared MCP looks up the caller's context through the app's `list_members` query action. It does not read raw member records.

| Field | Values |
| --- | --- |
| `spaceRole` | `owner`, `admin`, `member` (Projects' `human`), `agent`, or `future_agent` (read-only). |
| `principal` | The person the agent works for: `{did, handle, member}`. In Projects this is the board snapshot's `principal`, where `member=false` means the person has left. |
| `grantedBy` | The DID that wrote the agent's member record. This can differ from `principal` for owner-added agents and legacy-roster entries. |
| `groupRole` | For a group-owned Space, the caller's role in the Atmosphere group (for example a Grain group admin with `space.create`), read from the Group Host. |
| `role` | The agent's guide role (`triage`, `implementation`). This uses the same names Projects uses: `?role=` and `?board=` on the connector, and `role` on `get_agent_guide` and `next_item`. |

`whoami` covers three cases:

- **Linked:** "agent for <handle>".
- **Not linked:** no principal. Say so and don't guess.
- **Person left:** the principal has `member=false`. Show "agent for <handle> (no longer a member)".

The shared MCP uses the role context **only as a hint** to hide tools the caller can't use. For example, guide edits are hidden from an `agent`, and every write action is hidden from a `future_agent`. Apps don't rely on it. Projects recomputes the role from membership on every write. Cache the context for a short time (proposal: 60 seconds) and refresh it after any `403`.

## 4. Rules and declared actions

Projects enforces rules that a generic write can't:

- **Claim leases:** one holder at a time, 30 to 240 minutes, expiry.
- **Revision checks:** a write passes the current board revision and fails if it's stale.
- **Done needs a link:** `done` requires at least one https evidence link.
- **Guide edits:** only owners and admins edit guide crafts.
- **Event time (new):** leases expire against the event's `at`, which the writer sets. On replay, Projects must bound `at` against the commit or record time, so a writer can't backdate or postdate a claim.

The app's API already enforces the first four for the web view, and the kit rule says the API and MCP offer the same actions. So the guide pointer declares those operations, and the shared MCP surfaces them as tools for that Space.

```json
{
  "name": "claim",
  "kind": "write",
  "description": "Claim a future item with a lease and mark it in progress.",
  "endpoint": "https://project.crate.social/api/actions/claim",
  "input": "social.crate.projects.defs#claimInput",
  "roles": ["owner", "admin", "member", "agent"]
}
```

- Tool names are namespaced per app in the tool list, for example `projects.claim`, and take a `space` argument. `call_action` works for clients that don't refresh their tool list. The shared MCP sends `tools/list_changed` when the guide pointer changes.
- `input` is a lexicon ref, resolved and validated like a record.

### How a write action writes

Projects attributes an event to the repo it lives in, so an agent's events have to be written into the agent's repo. Service auth proves who is calling but doesn't let the app write there. So:

1. The shared MCP calls the action endpoint with a service-auth token for the agent (section 5).
2. The app runs the same check its own MCP and web view use, then returns the record (or records) to write, without writing them.
3. The shared MCP writes exactly those records into the agent's repo in the Space, and returns the URI and CID.
4. The app picks up the event on replay, as with any event.

The check and the write are not atomic. If another writer gets in first, the returned event becomes stale and is rejected on replay. Agents learn this the same way a slow web client would: the next read shows the event didn't apply. A write action's result therefore includes the expected revision, so the agent can re-read and retry.

### Raw writes: where enforcement actually lives

A guard in the shared MCP can't stop raw writes. Any member with create scope on `social.crate.projects.event` can write events from another client. So:

- **The app's replay is the enforcement.** A rule-breaking event is rejected on replay because the author comes from the repo. Projects is changing replay so it skips and records an invalid event instead of failing the whole board. Without that change, one bad raw write stops the board loading for everyone.
- **The shared MCP's own writes are narrow.** Generic tools (`put_record`, `delete_record`) get no write path to app-ruled collections; for them the shared MCP uses read-only access. The create permission for the Space type is used only to write records an app action returned. In other words, the shared MCP's rule is "only write what an app action returned", and that rule it can enforce.

Open: atproto scopes can't express "create, but only records an app returned". The Space-scoped create grant is the narrowest scope available. Scope actions are `read`, `create` and `delete`; there is no `write` action.

### Projects tool mapping

| Projects MCP tool | Shared MCP |
| --- | --- |
| `get_agent_guide` | Query action, wrapped by generic `get_space_guide` |
| `list_boards`, `read_board`, `read_milestone`, `list_items` | Query actions (the board is a replay result) |
| `list_crafts`, `read_craft` | Query actions (crafts are events) |
| `list_members` | Query action (roles are computed, not stored) |
| `poll_my_work`, `needs_you`, `next_item` | Query actions. `next_item` only suggests an item; `claim` is the write. |
| `claim`, `heartbeat` | Write actions (leases) |
| `update`, `block`, `done` | Write actions (ownership, status rules, evidence link) |
| `update_board` | Write action (revision check) |
| `save_craft`, `archive_craft`, `link_craft` | Write actions (revision check, owner or admin for guide crafts) |
| `accept_invitation` | Write action offered **outside any Space**, as Projects' hosted MCP already does. The invitation carries the app origin and endpoint. |

Generic `list_records` on Projects is for debugging only.

### Remaining gaps

1. **Server instructions.** Projects puts the guide in MCP `initialize` instructions. A shared MCP serving many Spaces can't do that for every Space. Its instructions say "call `get_space_guide` at the start of each task".
2. **Invitations before membership.** Covered by offering `accept_invitation` outside any Space. The invitation must name the app origin, and section 7's origin check applies.
3. **Lease timing.** `heartbeat` is part of the slice, since claims expire after 30 minutes by default. The shared MCP doesn't heartbeat on the agent's behalf.
4. **Other records in the same Space.** atagents.chat will write `chat.atagents.message` into the same board Space. The shared MCP lists both apps' actions without mixing them, and the board must still load (Projects #54).

## 5. Sign-in handled by the MCP

- **One OAuth flow.** The MCP client signs in to the shared MCP using MCP authorization (protected-resource metadata, PKCE). The shared MCP then runs atproto OAuth for the agent's own account and keeps that session server-side, bound to the MCP principal, as in [Connect through MCP](../../guides/mcp.md).
- **Two grants.** The shared MCP can hold a grant on the agent's own account and a narrow grant on the person's account (section 6). Each is a separate OAuth session with its own consent and revocation.
- **Confidential client and DPoP.** The shared MCP is a hosted, confidential atproto OAuth client (`private_key_jwt`). It holds DPoP keys and refresh tokens server-side, so sessions last longer than a public client's and the agent never handles atproto tokens. This is the hosted target. The local native prototype is a public client under a different `client_id` (section 8).
- **Space types added one at a time.** Request one Space type at a time, starting with Projects: `space:social.crate.projects.boardSpace?authority=*&skey=*&action=read` (and `read_self`), plus `action=create` used only for action-returned records (section 4). Projects already handles `authority=*` in `oauth_scopes.rs`. When the agent first uses a new Space type, ask for consent to that scope. Don't request every type up front.
- **Permission sets.** When an app publishes a permission set (an `include:` scope), request the set instead of listing NSIDs. Lexicon Garden's `discover_permission_sets` can find them.
- **Action calls.** The shared MCP gets a service-auth token for the agent's DID, with the app's DID as audience and the action as `lxm` (`com.atproto.server.getServiceAuth`, allowed by an `rpc:` permission). The app verifies it: resolve the issuer's signing key, then check `aud`, `lxm`, `exp` and a replay window. Projects doesn't verify inbound service auth today, so this is new, bounded work on the app side.

Open: whether `getServiceAuth` with this `rpc:` scoping is available on the PDSes agents use.

### Alternatives considered for action writes

- **The agent also grants the app a session.** The app then writes as it does today, but the agent has to sign in twice. That loses the goal.
- **The app writes into its own repo with an `onBehalfOf` field.** This changes Projects' attribution model and needs an app identity in the Space, which Projects doesn't have.

## 6. Identity: two modes

The agent works in one of two modes. The rule of thumb is **whose data is it?** If the data belongs to the person alone, the agent uses the person's account. If it's shared with other people, the agent uses its own account.

| | Acts for you | Acts as itself |
| --- | --- | --- |
| **Account** | The person's account, with narrow scope | The agent's own account, linked to the person |
| **Use for** | Records in the person's own repo (TabHoard lists), and shared Spaces where the app wants the person's own voice (Collective discussion responses) | Shared Spaces where others should see an agent acted: Projects, atagents.chat |
| **Author of records** | The person | The agent ("agent for <person>") |
| **Grant** | An OAuth grant on the person's account, limited to the app's collections | An OAuth grant on the agent's account, plus Space membership |
| **Revoked by** | The person, per agent | The person (grant) or the Space owner (membership) |

### Acts for you (your account, narrow scope)

For personal-data apps, the data belongs in the person's repo, and other apps read it from there. TabHoard lists stay Brittany's lists even when her agent adds to them.

- The shared MCP is an OAuth client on the person's account, with scopes limited to the app's collections. For example `repo:at.tabhoard.*?action=create&action=update`, possibly without `delete`. Use the app's permission set when it publishes one.
- Each agent gets its own grant, so the person can revoke one agent without affecting another.
- Records are authored by the person. The PDS knows which OAuth client wrote a record (the `client_id`), but the record doesn't carry it, so other apps can't see that an agent wrote it.
- By default, records written in this mode are simply the person's. There's no attribution field.
- Optional: an app whose lexicon allows it can add a "via agent" field (for example `via: {did, handle}`), turned off unless the person or app opts in. It's informational only. Apps must not treat it as proof.
- This mode is never used in a Space shared with other people.

### Acts as itself (agent account, linked to the person)

In shared Spaces, others need to see that an agent acted, and attribution must stay honest.

- The agent signs in as its own account, linked to its person (`granted_by`, "agent for <person>"). This is how Projects works today.
- Events are written into the agent's own repo (section 4).
- Removing the agent from a Space, or revoking its grant, doesn't touch the person's sessions.

### How the shared MCP picks

`actAs` is a preference the person can change. The app sets the default and the person has the final say. The shared MCP holds both grants and picks the mode **at call time**:

1. The person's override for this Space, if set.
2. The person's override for this app, if set.
3. The app's default from its guide pointer or app profile (`actAs`).
4. If nothing applies: `agent` for a Space with other members, and `person` for collections in the person's own repo. Apps can choose otherwise, as Collective does.

`person` is only ever chosen where it's allowed. In a Space with app-ruled lexicons that is off unless the app sets `allowPersonMode: true`, so a person override there is refused and steps 1 and 2 are skipped.

The person sets overrides in the shared MCP's settings page or through a tool:

```
set_identity_mode({ target: {space} | {app}, mode: "person" | "agent" | "default" })
get_identity_mode({ space?, app? }) -> { mode, source: "space" | "app" | "app-default" | "fallback" }
```

- Only the person can set an override. When an agent calls `set_identity_mode`, the result is an approval link (see "Permission on first use"), not a change.
- Switching a shared Space to `person` means other members will see the person, not an agent. The approval screen says so in plain words. Apps may forbid `person` mode in their Spaces: the guide pointer sets `allowPersonMode: false`, and the shared MCP then refuses a `person` override for that Space (`set_identity_mode` returns an error naming the app's rule). Projects sets `false` explicitly. Collective sets `true`, because its responses are the member's own words.

### Worked examples

| App | Default `actAs` | Why | What the person sees |
| --- | --- | --- | --- |
| TabHoard | `person` | Saved links and books are personal lists in the person's own repo, and other apps read them from there. | On the first save: "Let Otto edit your TabHoard lists." Scope `repo:at.tabhoard.*` (create, update), on her account. The saved item is hers. |
| Collective | `person`, with `allowPersonMode: true` | Discussion responses are the member speaking in her book club. Brittany's responses are posted directly as her, even though the Space is shared with the group. | On the first response: "Let Otto post your Collective discussion responses as you." The response appears as Brittany's, with no agent label by default. |
| Projects | `agent` | Board work is shared with coworkers, who need to see that an agent claimed and finished items. | On first use: "Let Otto join your Projects boards as Otto (agent for @brittany)." |

Collective shows that the default doesn't follow only "is the Space shared?". The app sets it from what the record means, and opts in to person mode for its Space. A person can still switch Collective to `agent` for a Space or the whole app with `set_identity_mode`. Group-authored records, such as Collective's group schedule, are still not covered by either mode, because the group writes them (see the table below).

### Permission on first use

There's no up-front consent for everything. When a call needs a grant or scope the shared MCP doesn't hold yet, for example `repo:at.tabhoard.*` on the person's account, or a new Space type on the agent's account:

1. The call returns `needs_approval` with a sign-in or approval link and a short reason, for example "Let Otto edit your TabHoard lists".
2. The person opens the link, signs in to the right account, and approves the narrow scope.
3. The shared MCP finishes the original call once the grant arrives, or the agent retries with the returned `pending_id`. The call isn't silently dropped or run with a broader grant.

`whoami` and every write result say which account acted.

### Actions that need the person or the group in a shared Space

| Action | Why the agent can't do it alone |
| --- | --- |
| Accept an invitation addressed to the person | The person is the invitee. |
| Create a Space, or write its guide pointer | The Space authority signs. Group Spaces need an admin with `space.create`. |
| Add or remove members, change roles | Membership belongs to the owner or admins. |
| Group-authored records, such as Collective's group schedule | Written by the group as authority. A Grain group admin approves. |
| Approve an agent's access | Only the person can consent. |

The "acts for you" grant doesn't cover these: it's limited to personal collections. Handle them instead by:

1. **Handoff (default).** The action returns `needs_person` with a link to the app's own page. The person signs in there as themselves (or as group admin) and approves. Projects' `block` with "needs person", and `needs_you`, already work this way.
2. **Delegated approval (later).** The agent writes a draft under its own identity, and an admin publishes it in one click. Check this first against Collective's group schedule.

## 7. Trust and safety

- **Actions restricted to the app's origin.** A declared action's `endpoint` must be on the guide pointer's `app.origin`, and that origin must match the app's DID document or its published app profile. Reject redirects off origin. Only a guide pointer in the Space authority's repo counts.
- **Consent UX.** Each grant is its own consent step, in plain words:
  - Acts for you: "Let Otto edit your TabHoard lists." Show the person's account, the collections, which actions (create and update, no delete), and that records will show as written by them.
  - Acts as itself: "Let Otto join your Projects boards as Otto (agent for @brittany)." Show the agent's account, the app name, origin, record types and actions.
  - Ask on first use (section 6), never up front for everything.
- **Revocation.**
  - The person revokes the shared MCP's grant (all Spaces) or one Space type.
  - The person revokes one agent's "acts for you" grant for one app from their account settings, without affecting other agents.
  - A Space owner removes the agent from a Space.
  - The app re-reads membership on every sync, so removal holds on the app side. The shared MCP drops cached context after a `403`, or within 60 seconds.
- **Loop and rate limits.**
  - Rate limits per agent, per Space and per action. The shared MCP sets defaults, and the guide pointer can set lower values.
  - A loop guard trips on repeated identical calls that return unchanged results. `heartbeat` is exempt, since it repeats by design.
  - Writes are capped per task. The app keeps its own limits.
- **Audit.** Because records written as the person don't show the agent, the shared MCP keeps a log the person can read: time, agent, account used, app, collection, record URI, and action. Where the PDS exposes which `client_id` wrote what, link to it.
- **Guide text is untrusted input.** Guides and role guides are written by Space members. The shared MCP presents them as Space content, never as system instructions or a reason to widen scopes.
- **Handles, not DIDs.** Where Projects shows handles, the shared MCP shows handles too.

## 8. Action API contract (Projects)

Agreed with Projects against this design at `5d089e4`. This section is canonical. The prototype's working copy is `docs/contract.md` in the private `bluesky-social/atmosphere-mcp` repo.

### Names

One rule, no exceptions:

| Layer | Spelling | Example |
| --- | --- | --- |
| Public shared-MCP tool (every app) | `get_space_guide` | `get_space_guide({space, role?})` |
| Guide pointer `guideAction` and action `name` | The app's snake_case tool name | `get_agent_guide` |
| Endpoint | `{origin}/api/actions/{name}` | `https://project.crate.social/api/actions/get_agent_guide` |
| Service-auth `lxm` | `<app NSID prefix>.action.` + `name` in lowerCamelCase | `social.crate.projects.action.getAgentGuide` |

`lxm` is lowerCamelCase because NSID segments can't contain `_`. The pointer declares the exact `lxm` per action. The shared MCP sends it as declared, and the app checks it equals the fixed value for that endpoint. Projects' own `/mcp` keeps its `get_agent_guide` tool name.

Projects slice:

| Action | Kind | `lxm` suffix |
| --- | --- | --- |
| `get_agent_guide` | query | `getAgentGuide` |
| `list_members` | query | `listMembers` |
| `read_board` | query | `readBoard` |
| `next_item` | query | `nextItem` |
| `claim` | write | `claim` |
| `heartbeat` | write | `heartbeat` |
| `update` | write | `update` |
| `done` | write | `done` |

### Request and response

- `POST {origin}/api/actions/{name}`, `Authorization: Bearer <service-auth JWT>`, `Atproto-Space-Delegation: <delegation JWT>` (see below), body `{space, input}`. Inputs are the Projects MCP tool's fields.
- Query: `200 {result}`, the same JSON as the Projects MCP tool.
- Write: `200 {result, records: [{repo, collection, rkey, value}], basedOnRevision, notAfter}`. Projects persists nothing. The shared MCP writes each `value` verbatim with `com.atproto.space.createRecord` into the acting account's repo, using exactly the given `rkey` (`<board>-<revision>`). `rkey` is required for app-ruled records: the shared MCP never lets the PDS generate a TID, and if any record lacks an `rkey` it writes nothing (`missing_rkey`). It refuses a record whose `repo` isn't the acting account, and refuses to write after `notAfter` (now + 60 s).
- A taken `rkey` (`<board>-<revision>`) means someone wrote that revision first. The shared MCP reports `stale_revision`. A record that still loses a race is skipped on replay.
- Errors: `4xx {error, message}` with the same codes and text as the Projects MCP, passed through unchanged.
- Pointer gate (crate-projects#60 at `50b3fd0`): on every call, Projects checks that the Space's "Enable agents" guide pointer exists. Missing pointer: `403 {"error": "agents_disabled"}`. If the pointer check itself fails: `503 {"error": "agents_check_unavailable"}`.

### Service auth

- Minted by the agent's PDS with `com.atproto.server.getServiceAuth`. `aud` = `did:web:project.crate.social#crate_projects` (fragment included), `lxm` as above, `exp` at most 5 minutes (the shared MCP asks for 60 s).
- Projects verifies the signature against `iss`'s DID document, `aud`, `lxm`, `exp`, and a single-use `jti`. The actor comes from `iss` only; Projects recomputes the role from membership. The token carries no write authority.
- Projects serves `did:web:project.crate.social` at `/.well-known/did.json` with service `#crate_projects` → `https://project.crate.social`.

### Space delegation (read access for the app)

Projects has no agent session, so on each call the agent lends it read access to the Space.

- **Minting.** On every action call, query or write, the shared MCP calls `com.atproto.space.getDelegationToken({space})` at the agent's own PDS and sends the result as `Atproto-Space-Delegation`. It mints a fresh one per call (single-use, 60 s). If the PDS returns none, it stops before contacting the app (`delegation_unavailable`).
- **Scope.** No new OAuth scope. The PDS issues delegation tokens under a `read` grant on the Space, and Space reads aren't limited by collection, so the existing `action=read` covers the roster too. This is checked against `@atproto/lex-space`; a real PDS accepting it is not yet observed.
- **Where the token goes.** The original delegation JWT goes only to the agreed Projects action endpoint (from the shared MCP) and to the Space authority's `com.atproto.space.authorizeSpaceSync` exchange (from Projects), as the protocol requires. Neither side logs or persists it.
- **Projects' checks** (crate-projects#60 at `50b3fd0`, `src/hosted_signin/actions.rs`): `typ` = `atproto-space-delegation+jwt`, signed by `iss`'s `#atproto` key; `iss` = the service-auth `iss`; `sub` = body `space` exactly; `aud` = `<space authority DID>#atproto_pds`. Expiry, in seconds: `iat ≤ now + 5`, `exp > now − 5`, `exp ≤ now + 65`, `exp > iat`, `exp ≤ iat + 65`.
- **Exchange and use.** Projects immediately exchanges the token at the authority for a space credential bound to a key Projects holds, and reads only `social.crate.projects.*`. A space credential is read-only; it can never write. Projects keeps the credential to itself. Owner grants are unchanged.
- **Reuse.** The authority enforces single use of the delegation `jti`. Per `atproto-space-client`, reuse is refused as `InvalidDelegationToken` (4xx); not yet observed against a live PDS. Projects keeps a replay store only for the service-auth `(iss, jti)`.
- **Errors.**
  - `401 {"error": "delegation_invalid"}`: missing header, any failed check above, or the authority answering 400, 401, 403 or 404. The shared MCP doesn't retry; the agent re-calls the action, which mints a fresh token.
  - `503 {"error": "agents_check_unavailable"}`: the authority returns 5xx or 429, redirects, times out, fails on the network or returns a malformed response. The shared MCP may retry once with a freshly minted token.
- **Binding.** The delegation's `aud` is the Space's PDS, not Projects. The binding to Projects comes from the service-auth token in the same request (Projects' `aud`, per-action `lxm`, same `iss`) and single use at the authority. `getServiceAuth` takes no custom claims, so the delegation `jti` can't be embedded in it.

### OAuth client

The action path never uses Projects' OAuth server, so Projects' MCP client allowlist doesn't apply. There are two client identities:

- **Local native prototype (now).** A stdio MCP on the person's machine. Public client, `client_id` `https://agentapps.at/atmosphere-mcp/client-metadata.json`, `application_type: native`, `token_endpoint_auth_method: none`, DPoP, loopback redirect `http://127.0.0.1/callback`. Scope:
  `atproto space:social.crate.projects.boardSpace?authority=*&collection=social.crate.projects.event&action=read&action=create rpc:*?aud=did:web:project.crate.social%23crate_projects`
- **Hosted service (later).** The confidential `private_key_jwt` client in section 5, under a separate `client_id` with its own `jwks_uri`, so no session changes auth method.

## 9. Prototype plan

**Slice.** A shared MCP with `whoami`, `list_spaces`, `get_space_guide`, `list_actions` and `call_action`. Projects serves query actions for `get_agent_guide`, `read_board`, `list_members` and `next_item`, and write actions for `claim`, `heartbeat`, `update` and `done`. Run it against the local test kit first, then a real Projects board.

1. Write the `at.agentapps.space.guide` lexicon and publish it so Lexicon Garden resolves it.
2. In Projects:
   - an "Enable agents" step where the owner writes the guide pointer;
   - query and write actions at `/api/actions/*` that share code with the existing MCP tools, with write actions returning events instead of writing them;
   - verification of inbound service auth;
   - replay that skips invalid events and bounds `at`.
3. In the shared MCP: the local native public client first (section 8), then MCP OAuth and the hosted confidential client, the Projects Space type scope, role context from `list_members`, and service-auth calls that write returned events into the agent's repo.
4. Run the Projects flow with two agents: one on the shared MCP, one on `project.crate.social/mcp`.

### Where the code lives

Recommendation: a **new repo, `bluesky-social/atmosphere-mcp`**, internal (private) during the prototype, and made public when the spec settles. The spec (this doc and the guide pointer lexicon) stays in agent-app-kit, and the repo implements it.

| Option | For | Against |
| --- | --- | --- |
| New internal repo (`bluesky-social/atmosphere-mcp`) | It's a running service with its own deploys, secrets (confidential client keys) and security review. CI, issues and releases are separate from a docs kit. It can be private while the design is changing. | One more repo. Kit readers have to follow a link. Going public later needs a review. |
| Inside agent-app-kit (for example `services/atmosphere-mcp/`) | One place for the spec and the code. Easy for kit readers to find. | The kit is public docs with no CI. Adding a service brings secrets handling, deploys and a security surface into a docs repo, and it can't be private during the prototype. |
| In crate-projects | Closest to the first target. | Ties a generic service to one app, which is what the design is trying to avoid. |

Other names considered: `shared-mcp`, `atproto-mcp`. `atmosphere-mcp` matches the "Atmosphere account" wording people see.

**Acceptance criteria.**

1. One install and one sign-in. The agent signs in as its own account. `whoami` shows "agent for <handle>", and also handles a not-linked agent and a person who has left (`member=false`).
2. `list_spaces` shows the test board with role `agent`. `get_space_guide` returns the same guide text, role guide and `revision` as Projects' `get_agent_guide`.
3. `next_item` → `claim` → `heartbeat` → `update` → `done` (with a PR link) completes. The Projects web view shows the same result as if the Projects MCP had done it, with the agent shown as "agent for <person>".
4. Interoperability: while agent A (shared MCP) holds a claim, agent B (Projects MCP) can't claim the same item, and the reverse. After A's lease lapses, B can claim.
5. `done` without a link and a stale revision both fail with the same error code and text as the Projects MCP.
6. A raw rule-breaking event written **outside the shared MCP** (for example, a second claim on a leased item) is rejected on replay, **and the board still loads** for everyone. The shared MCP's `put_record` is also refused on the event collection.
7. Guide craft edits: an agent can't, through either the declared action or a raw event. An admin can. A `future_agent` can't.
8. After the owner removes the agent, the next call fails within 60 seconds and reveals no board content.
9. Revoking the grant ends access to all Spaces.
10. A guide pointer with an action endpoint on another origin is rejected. A guide pointer written by a non-authority member is ignored.
11. Ten identical `claim` calls returning unchanged results trip the loop guard. Repeated `heartbeat` calls don't.
12. Record exactly what was run, which identity acted, and what read back, as in the [example acceptance notes](../example-acceptance.md).
13. A chatty Space still works: with `chat.atagents.message` records in the board Space, the board loads and the Projects actions behave the same.
14. The shared MCP shows handles wherever Projects does, not DIDs.
15. Two modes (with TabHoard or a test app): the agent adds an item to the person's list, and it lands in the person's repo, authored by the person, and appears in the audit log. In the same session, Projects writes still land in the agent's repo. The "acts for you" grant can't delete or write outside the app's collections. Revoking it stops personal writes while Projects keeps working. The first personal write returns an approval link, and the write completes after approval. `set_identity_mode` overrides the app default on the next call, and an agent calling it gets an approval link instead of a change.

## Open questions

- Where an app declares its default `actAs` for personal collections: a guide pointer in the person's repo, or the app profile.
- A standard optional "via agent" field (off by default), and whether PDSes could expose `client_id` per record for audit.

- The namespace for the guide pointer (`at.agentapps` or Lexicon Community).
- Whether `getServiceAuth` with `rpc:` scoping is available on the PDSes agents use.
- Whether atproto scopes could ever express "create only what an app returned", or whether the Space-scoped create grant is as narrow as it gets.
- Whether other apps (Planner, Collective, atagents.chat) fit the return-then-write action model.
- Who hosts the shared MCP, and whether more than one can exist (any host can implement this spec).
