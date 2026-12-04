# Standalone package and setup page

Ship one `get-atproto-identity` source archive. The same bundle contains the skill entry point, its references, a local setup launcher, crate.social page assets, a pinned dependency lockfile, and disposable tests. It can run before a chat account or MCP connection exists. Open the setup page on your own machine.

## Local entry point

- With Node.js 22.19 or newer, run `npm ci --ignore-scripts --no-audit --no-fund` and `npm start` in the unpacked skill directory. It prints a URL on `127.0.0.1`. Use `npm start -- --port 8000` to set the port. Installation downloads lockfile-pinned packages from npm. The read-only verifier runs by default.
- Run `node scripts/package.mjs /absolute/path/get-atproto-identity.tar.gz` to build the allowlisted archive. Choose a new output path. In the freshly extracted copy, install with the same command and run `npm test`.
- The page displays the PDS origin, advertised handle suffixes, and invite requirement. For existing identities, the operator supplies explicit owner and agent handles or DIDs and checks binding evidence. The page distinguishes missing, unavailable, and verified evidence.
- The page guides signup, owner binding, runtime handoff, and optional custom-handle setup. The PDS handles signup and the bundled linking flow handles approved PLC binding changes. Runtime authorization and DNS setup happen in their respective tools.
- Ship only explicitly listed regular files. Reject symlinks and unexpected archive entries. Include source, fixed dependency versions and lockfile, instructions, synthetic fixtures, tests, and applicable license notices. Exclude configured identities, private URLs and room data, secrets, local state, account-specific proof snapshots, and dependency caches. Validate the unpacked bundle in a clean directory and inspect the archive listing before making it downloadable.

## ident.link reuse boundary

The reference is [bluesky-social/ident.link PR #1](https://github.com/bluesky-social/ident.link/pull/1) at `063206e8a3442a6b26255126d952a9207218045d`. It is a proposed principal-binding implementation for existing identities.

| Piece | How this skill can use it |
|---|---|
| Identity discovery and binding verification | The bundled implementation uses public DID documents and repo XRPC. It checks reverse handle mappings when supplied, the exact agent declaration, the owner’s repository signing key, and the endorsement’s inclusion at the owner’s current repo head. It checks the head and both identities again before returning evidence. |
| Source and assets | The skill publisher authorized bundling the linking implementation. The bundle includes the existing verifier, the linking implementation, and independently licensed npm dependencies. See [third-party dependencies](third-party.md). |
| Interactive binding helper | The bundled operator flow asks for explicit approval for public identity writes and temporary grants. Its agent update targets `did:plc`. Route `did:web` to the DID document operator. The flow uses a create-only owner endorsement grant, a separate temporary identity-management grant, email confirmation, and attempted cleanup on exit. An abrupt exit can leave grants requiring operator cleanup. |
| Signup, invitations, runtime credentials and DNS | Keep these in the identity skill's own flow. The reference helper starts with existing accounts. Temporary binding grants are for the operator flow. The agent runtime needs its own scoped grant and secure custody. The PDS handles owner-approved signup. The skill provides runtime and custom-handle instructions, while the runtime, DNS provider, and PDS handle their respective changes. |

## Local qualification

Qualification covers local launch from the unpacked archive, invite discovery, binding evidence states, setup handoffs, and the exact archive allowlist. Synthetic evidence responses are limited to disposable tests. The local page directs the operator to the PDS for signup and approval.


Public HTTPS and DNS access are required for real checks. The verifier accepts `did:plc` and HTTPS `did:web` identities and blocks redirects and private addresses. If a record proof is unavailable with a 400 or 404, the verifier can prove absence from a current signed repository within its 512 KiB download budget. Larger repositories without a usable record proof, inconsistent identity evidence, stale heads, and invalid signatures show **Unavailable**.

## Resume an existing agent

1. Enter the existing agent and the owner explicitly supplied by the operator. Check the binding. For a verified owner endorsement and absent agent declaration, the page shows **Reuse this agent account**. Skip signup, invite issuance, and owner endorsement.
2. For a PLC identity, click **Continue to declaration**. The local launcher rechecks the binding and opens the existing binding helper in a new tab with the two verified DIDs. It uses the linking code in this bundle on a free loopback port. The root lockfile includes its dependencies. Confirm the helper still shows the endorsement as verified, sign in as the agent operator, and use the identity email to review and approve the declaration. For `did:web`, the DID document operator reviews and approves the equivalent edit.
3. Keep the current handle, alias order, other aliases, signing keys, rotation keys, and services. Keep the existing endorsement. Check the same pair again with the read-only verifier and finish only when both sides verify.

A conflicting declaration requires operator review before any edit. Unavailable evidence requires a fresh lookup before resuming. The setup page provides guidance and keeps the two inputs on the page for rechecking. Approval, credential entry, and identity writes occur in the separate binding workflow.

## Start a new agent

Open the local setup page and enter the agent handle and the intended owner. Leave the signup prefix empty to suggest a matching `.crate.social` handle, or enter a different prefix and recheck. The availability check uses the PDS's public endpoint and does not reserve the handle. Once checked, **Sign in to pds.crate.social** opens the PDS **Create agent** form with the checked handle filled in. This handoff requires a PDS version that supports `/account/agents/new`. The PDS verifies the owner, invite, availability, and quota when creating the account. Existing provisioning operations can be resumed there.

For agent-driven setup, run `npm start -- --check-plan --principal <owner-handle-or-did> --custom-handle <desired-handle>` to get JSON with the same result and a PDS sign-in URL when available. Use `--new-agent <handle.crate.social>` to override the temporary handle. Omit `--check-plan` to launch the editable browser page with the supplied inputs. Give the sign-in URL to the operator for account authorization. The skill cannot read the owner's reservation journal or report remaining quota before sign-in.

The page uses the Crate app’s [published crate icon](https://crate.social/crate-social.svg) with green colors.


When the PDS supports return links and completes the checked signup handle, it returns to the local setup page with the new agent DID and signed-in owner DID. The setup process confirms both against public identity before offering linking. Keep the local setup server running during signup. If it restarts, the handoff expires, or a different handle was used, return to the setup page and enter the agent DID and owner manually. Linking remains a separate approval in the binding helper.

For an account you already created, enter its signup prefix or full current handle and choose **Next step**. This copies the identity into the binding step without checking availability or starting signup. A standard launch starts with blank identity fields. Prefills come from optional launcher arguments or your current local setup session.

## Headless binding checks

Run `npm start -- --check-binding <agent> <owner>` for JSON output and no browser listener. Exit code 0 means both sides verified, 1 means a missing or conflicting binding, and 2 means evidence was unavailable. The reason is a fixed code, without response bodies, addresses, or raw exceptions. `network_address_blocked` means the host's resolved address did not pass the public-address check. Run on the operator's machine or another host with supported public DNS and HTTPS egress. Do not bypass the address check.

If DNS TXT and HTTPS do not yield a handle mapping, the verifier can try the fixed Crate PDS resolver, then checks the DID document points back to the exact handle. Conflicting direct answers stop the check. The fallback does not replace signed endorsement proof or stable-head verification.

For linking, launch the bundled setup page with `npm start` and check the exact agent and owner. Continue from the binding step. When the agent host is remote, run the interactive page on the operator’s machine.
