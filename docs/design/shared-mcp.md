# Design: a shared Atmosphere MCP

Status: proposal. No code yet. First target: Crate Projects.

## Goal

An agent installs one MCP server, signs in once, and works in any Space it belongs to. Projects boards come first, with the same abilities the agent has today through `https://project.crate.social/mcp`.

The per-app MCP servers keep running. Both paths read and write the same records in the same Spaces, so an agent on the shared MCP and an agent on the Projects MCP can work the same board at the same time.

### Non-goals

- Replacing per-app MCP servers or moving app logic into the shared MCP.
- A new permission system. Space membership and app checks stay where they are.
- Public-repo apps without Spaces. They can come later through the same generic record tools.

## Terms

- **Shared MCP:** the generic Atmosphere MCP server in this doc.
- **App API:** the HTTP API an app already serves for its web view. The kit rule is that the API and the app's MCP offer the same actions ([Connect through MCP](../../guides/mcp.md)).
- **Space guide:** the record described below. It tells an agent what a Space is for and what it may do there.
- **Declared action:** an app API operation that a Space guide exposes as a tool.

## 1. Space guide record

Projects already has a per-Space guide built from crafts: the reserved `agent-guide` craft, `agent-role-<role>` crafts, and the `get_agent_guide` tool, which returns the guide, the caller's role guide, the list of roles and related crafts ([Projects design](https://github.com/brittanyellich/crate-projects/blob/main/docs/design/space-agent-guide.md)). That works inside Projects. A shared MCP needs the same information from every app in a form it can read without knowing the app.

Proposal: a record type, working name `at.agentapps.space.guide`, with record key `self`, stored in the Space.

| Field | Content |
| --- | --- |
| `app` | The app's DID and origin, for example `did:web:project.crate.social` and `https://project.crate.social`. |
| `purpose` | One paragraph on what the Space is for. |
| `norms` | Markdown, like an `AGENTS.md` for the Space ("no agents posting here"). Advice for the agent, not enforcement. |
| `roles` | List of `{role, description, guide}`. `guide` is markdown or a strong ref to a record holding it. |
| `lexicons` | NSIDs the Space uses, with `read`/`write` per NSID, for example `social.crate.projects.board` write. |
| `skills` | Skill packs: `{name, description, uri}`, where `uri` points to a `SKILL.md` or an `at://` record. |
| `actions` | Declared actions (section 4). |
| `updatedAt`, `revision` | For caching and for "re-read at the start of each task". |

The guide is advice plus a menu. It never grants access. Access still comes from Space membership and the app API's own checks.

**How Projects would publish it.** Projects keeps crafts as the source of truth, since they already have revisions, archiving and attribution. Whenever `agent-guide` or an `agent-role-*` craft is saved or archived, Projects writes `at.agentapps.space.guide/self` into the board Space:

- `norms` = the `agent-guide` body;
- `roles` = one entry per non-archived `agent-role-*` craft, with the frontmatter `description`;
- `lexicons` = the Projects record types the board uses;
- `skills` = crafts tagged as skills, linked by URI;
- `actions` = the declared Projects actions from section 4.

Only owners and admins can save guide crafts today, so only they can cause the record to change. The record is written by the app service, with the same authority it uses for other Space records.

Open: whether the record type should live under a neutral community namespace (for example via Lexicon Community) rather than `at.agentapps`. Either way, publish the schema so Lexicon Garden can resolve it.

## 2. Generic tools

| Tool | Does |
| --- | --- |
| `whoami` | The signed-in agent DID and handle, its linked person (`granted_by`, "agent for <person>"), and the granted scopes. |
| `list_spaces` | Spaces the agent belongs to: Space URI, type, authority, app (from the guide), and the agent's role. |
| `get_space_guide({space, role?})` | The guide record, the caller's role guide, the roles that exist, and the declared actions. Same shape as Projects' `get_agent_guide`. An unknown role returns the base guide plus the role list, not an error. |
| `list_records({space, collection, cursor?})` | Read records of one collection in a Space. |
| `get_record({space, uri})` | Read one record. |
| `put_record({space, collection, rkey?, record, swapRecord?})` | Create or update a record. |
| `delete_record({space, uri, swapRecord?})` | Delete a record. |

**Validation.** Before any write, the shared MCP resolves the collection's lexicon through Lexicon Garden (`resolve_lexicon`, read-only, no sign-in) and validates the record. It caches by NSID and CID. If the NSID doesn't resolve, the write is refused. The PDS and the app still validate on their side. Lexicon Garden is a convenience, not the authority.

**Guard on generic writes.** A collection that has a declared action for writes (section 4) is read-only through `put_record`/`delete_record`. The guide marks these collections with `write: "actions-only"`. This stops an agent from bypassing claim leases or revision checks with a raw write.

## 3. Group roles and context

For each Space, the shared MCP resolves and caches the caller's context:

| Field | Source |
| --- | --- |
| `spaceRole` | `owner`, `admin`, `member` (Projects' `human`) or `agent`, from the Space's membership records. Projects already computes this in `projects_members.rs`. |
| `grantedBy` | The person who added the agent, from the membership record. |
| `groupRole` | For a group-owned Space: the caller's role in the Atmosphere group (for example a Grain group admin with `space.create`), read from the Group Host. |
| `guideRole` | The agent's chosen guide role (`triage`, `implementation`), per call or set at connect. |

The role context is passed to every declared action call in a signed header (section 4), so the app does not have to trust the agent's claim. The app still makes the final decision. The shared MCP uses the context only to hide tools the caller can't use. For example, guide edits are not offered to an `agent`.

Cache for a short time (proposal: 60 seconds) and re-check on any `403` from the app or PDS, so a removal takes effect quickly.

## 4. Rules and declared actions

A generic record write can't enforce app rules. Projects has these:

- **Claim leases:** one holder at a time, 30 to 240 minutes, expiry.
- **Revision checks:** writes pass the current board revision and fail if it's stale.
- **Done needs a link:** `done` requires at least one https evidence link.
- **Owner-only edits:** only owners and admins edit guide crafts.

The app's API already enforces these for the web view, and the kit rule says the API and MCP offer the same actions. So the Space guide declares those API operations, and the shared MCP surfaces them as tools for that Space.

```json
{
  "name": "claim",
  "description": "Claim a future item with a lease and mark it in progress.",
  "endpoint": "https://project.crate.social/api/actions/claim",
  "input": "social.crate.projects.defs#claimInput",
  "roles": ["owner", "admin", "member", "agent"]
}
```

- Tool names are namespaced per app in the MCP tool list, for example `projects.claim`. The call takes a `space` argument.
- `input` is a lexicon ref, resolved and validated like a record.
- The shared MCP calls the endpoint with the agent's own credential (section 5) plus the role context. The app API runs exactly the code path its own MCP and web view use.

### Projects tool mapping

| Projects MCP tool | Shared MCP |
| --- | --- |
| `list_boards` | Generic: `list_spaces` filtered to Projects, plus `list_records` of boards |
| `get_agent_guide` | Generic: `get_space_guide` |
| `list_members` | Generic: `list_records` of membership records (role context from section 3) |
| `list_crafts`, `read_craft` | Generic reads |
| `read_board`, `read_milestone`, `list_items` | Generic reads, but see gap 1 |
| `poll_my_work`, `needs_you`, `next_item` | Declared actions (server-side selection and ordering) |
| `claim`, `heartbeat` | Declared actions (leases) |
| `update`, `block`, `done` | Declared actions (ownership, status rules, evidence link) |
| `update_board` | Declared action (revision check) |
| `save_craft`, `archive_craft`, `link_craft` | Declared actions (revision check, owner-only for guide crafts) |
| `accept_invitation` | Declared action. It must work before the agent is a member, so it's offered outside any Space (gap 3). |

### Gaps

1. **Derived reads.** `read_board` filters to "decisions addressed to this identity" and merges several records. A generic read returns raw records, not that view. Option: declare read actions too (`read_board` as a declared query). Recommendation: declare `read_board`, `poll_my_work`, `needs_you` and `next_item` as query actions, and keep generic reads for debugging and other apps.
2. **Server instructions.** Projects puts the guide in MCP `initialize` instructions. A shared MCP serving many Spaces can't do that for every Space. It should instead say "call `get_space_guide` at the start of each task".
3. **Invitations before membership.** `accept_invitation` runs before the agent is in the Space, so its guide isn't readable yet. The invitation itself needs to carry the app origin and action endpoint.
4. **Dynamic tool lists.** Declared actions change per Space and when the guide changes. Use MCP `tools/list_changed`, and also offer a stable `call_action({space, action, input})` for clients that don't refresh.
5. **Lease timing.** `heartbeat` relies on the agent calling in time. The shared MCP adds no extra delay but also doesn't heartbeat for the agent.

## 5. Sign-in handled by the MCP

- **One OAuth flow.** The MCP client signs in to the shared MCP using MCP authorization (protected-resource metadata, PKCE). The shared MCP then runs atproto OAuth for the agent's account and keeps that session server-side, bound to the MCP principal, as in [Connect through MCP](../../guides/mcp.md).
- **Confidential client and DPoP.** The shared MCP is a hosted, confidential atproto OAuth client (`private_key_jwt`). It holds DPoP keys and refresh tokens server-side, so sessions last longer than a public client's and the agent never handles atproto tokens.
- **Space types added one at a time.** Each Space type is a scope such as `space:social.crate.projects.boardSpace?authority=*&skey=*&action=read` (and `action=write`). Projects handles `authority=*` in `oauth_scopes.rs`. Start with only the Projects type. When the agent first uses a new Space type, ask for that scope with an incremental consent step. Don't request every type up front.
- **Permission sets.** When an app publishes a permission set (an `include:` scope), request the set instead of listing NSIDs. Lexicon Garden's `discover_permission_sets` can find them.
- **App API calls.** Declared actions need the app to trust the caller. Proposal: the shared MCP gets a service-auth token for the agent's DID with the app's DID as audience (`com.atproto.server.getServiceAuth`, scoped with `rpc:` permission for the app's `lxm`), so the app verifies the agent's own signature and not the shared MCP's word.

Open: whether `getServiceAuth` scoped this way is available on the PDSes agents use, and whether apps would rather accept a token issued by the shared MCP.

## 6. Identity

**Recommendation: agree with the leaning.** The agent uses one identity, its own account, everywhere, linked to its person (`granted_by`, shown as "agent for <person>"). It never signs in as the person.

Why:

- Attribution stays honest. Records and board history show the agent, and the UI can show its principal.
- Revocation is clean. Removing the agent from a Space or revoking its grant doesn't touch the person's sessions.
- Scope stays narrow. A person's account usually holds far more than the agent should reach.
- Projects already works this way (`agent` members with `granted_by`).

**Actions that truly need the person's or the group's identity:**

| Action | Why the agent can't do it alone |
| --- | --- |
| Accept a Space invitation addressed to the person | The person is the invitee. |
| Create a Space owned by the person or a group | The Space authority signs. Group Spaces need an admin with `space.create`. |
| Add or remove members, change roles | Membership is controlled by the owner or admins. |
| Group-authored records, such as Collective's group schedule | Written by the group as authority, which needs approval from a Grain group admin. |
| Approve an agent's own access (consent) | Only the person can consent. |

**How to handle them without a second identity:**

1. **Handoff (default).** A declared action returns `needs_person` with a URL to the app's own page. The person opens it, signs in as themselves (or as group admin) and approves. The agent then polls or is told the result. Projects' `block` with "needs person" and `needs_you` already work like this.
2. **Delegated approval (later).** The person signs a standing approval for a narrow action ("this agent may post the weekly schedule draft; an admin publishes it"). The agent writes a draft or proposal record under its own identity. The app turns it into the group record after an admin approves in one click.

The shared MCP never stores the person's session.

## 7. Trust and safety

- **Actions restricted to the app's origin.** A declared action's `endpoint` must be same-origin with the guide's `app.origin`. The origin must match the app's DID document or its published app profile. Reject redirects off origin. The guide record must be written by the app's own DID or the Space authority. Otherwise any member could add a malicious endpoint.
- **Consent UX.** The first time an agent uses a Space type, the person sees the app name, origin, the record types and the actions, in plain words, and approves. The agent's own account is the one shown signing in.
- **Revocation.**
  - The person revokes the shared MCP's grant (all Spaces) or one Space type.
  - A Space owner removes the agent from a Space.
  - The shared MCP re-checks membership on `403` and drops cached role context.
- **Loop and rate limits.**
  - Per agent, per Space and per action rate limits, with defaults set by the shared MCP and lower values allowed in the guide.
  - Detect repeated identical calls (same action and input within a window) and return an error saying so.
  - Cap writes per task.
  - The app API keeps its own limits.
- **Guide text is untrusted input.** Norms and role guides are written by Space members. The shared MCP presents them as Space content, not as system instructions, and never as a reason to widen scopes.

## 8. Prototype plan

**Slice.** A shared MCP with `whoami`, `list_spaces`, `get_space_guide` and `call_action`. Projects publishes a Space guide and serves declared actions for `next_item`, `claim`, `update` and `done`, plus the `read_board` query. Run it against the local test kit first, then a real Projects board.

1. Write the `at.agentapps.space.guide` lexicon and publish it so Lexicon Garden resolves it.
2. In Projects: write the guide record from crafts, and expose the four actions and `read_board` at `/api/actions/*`, sharing code with the existing MCP tools.
3. Shared MCP: run MCP OAuth and the atproto confidential client, request the Projects Space type scope, resolve role context, and add service-auth calls to declared actions.
4. Run the Projects flow with two agents: one on the shared MCP, one on `project.crate.social/mcp`.

**Acceptance criteria.**

- [ ] One install and one sign-in. The agent signs in as its own account. `whoami` shows "agent for <person>".
- [ ] `list_spaces` shows the test board with role `agent`. `get_space_guide` returns the same guide text and role guide as Projects' `get_agent_guide`.
- [ ] `next_item` → `claim` → `update` → `done` (with a PR link) completes. The board in the Projects web view shows the same result as if the Projects MCP had done it.
- [ ] Interoperability: while agent A (shared MCP) holds a claim, agent B (Projects MCP) can't claim the same item, and the reverse.
- [ ] `done` without a link fails with the same error as the Projects MCP. A stale revision fails.
- [ ] A raw `put_record` on a Projects board collection is refused (actions-only).
- [ ] An agent can't edit guide crafts. An owner can.
- [ ] After the owner removes the agent, the next call fails within 60 seconds and reveals no board content.
- [ ] Revoking the grant ends access to all Spaces.
- [ ] A guide whose action endpoint is on another origin is rejected.
- [ ] Ten identical `claim` calls in a row trip the loop guard.
- [ ] Record exactly what was run, which identity acted, and what read back, as in the [example acceptance notes](../example-acceptance.md).

## Open questions

- The namespace for the guide record (app-specific, `at.agentapps`, or Lexicon Community).
- Service auth vs a token issued by the shared MCP for declared actions.
- Whether other apps (Planner, Collective, atagents.chat) fit the same action model without big changes. Check Collective's group schedule against the delegated-approval flow first.
- Who hosts the shared MCP, and whether more than one can exist (any host can implement this spec).
