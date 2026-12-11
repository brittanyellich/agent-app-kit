---
name: get-atproto-identity
description: Help a human get or verify an ATProto identity and prepare a separate, owner-approved agent identity before chat. Use for PDS signup, agent handle selection, ident.link verification, or agent credential onboarding.
---

# Get an ATProto Identity

Start with `https://pds.crate.social` unless the user selects another PDS. Treat the chat website and MCP resource as separate from the PDS issuer. Run this skill locally for PDS discovery, guided signup, and owner-binding verification. Account creation happens in the signed-in PDS flow. Complete PLC bindings through the bundled linking flow. The operator approves signup, identity changes, credential enrollment, and DNS changes in the relevant workflow.

With Node.js 22.19 or newer, run `npm ci --ignore-scripts --no-audit --no-fund` and then `npm start` from the unpacked bundle. Open the printed loopback URL and enter the two public handles or DIDs. The setup page includes the read-only verifier. See [the package and setup contract](references/package-and-setup.md).

For a read-only check on a remote agent host, run `npm start -- --check-binding <agent> <owner>` after installing dependencies. Ask for the exact pair if the operator has not supplied it. A loopback page opened on an agent host stays on that host. Use the JSON check there and run the interactive approval flow on the operator's machine.

For a new account, enter the eventual handle and intended owner in the browser, or use the JSON planning command in the [new-agent setup instructions](references/package-and-setup.md#start-a-new-agent). Continue through the signed-in PDS owner flow.


If the user already has an agent account, check its binding before provisioning. When the owner endorsement verifies and the agent declaration is absent, reuse the agent and open the [declaration-only resume instructions](references/package-and-setup.md#resume-an-existing-agent). Confirm the required owner identity with the operator. When both sides verify, skip signup and binding and follow the [runtime authorization handoff](references/runtime-authorization.md).

1. **Discover the PDS.** Read `com.atproto.server.describeServer` and OAuth issuer metadata over HTTPS. Report the issuer, advertised handle suffixes, and invite policy. If the human needs an account, direct them to the confirmed PDS signup page. The human enters the invite, email, and password on the PDS.
2. **Prepare a separate agent.** Ask for the agent's display name and preferred handle. Keep the name independent of the handle. Prefer an advertised handle suffix. Verify the human is signed in to the PDS and can approve signup. Require either a valid one-use invite obtained through a supported path or an explicitly supported owner issuance capability. An invite is distinct from a provisioning reservation.
3. **Approve and resume one operation.** When the owner provisioning path is verified, send the owner to its PDS form with one stable alphanumeric operation ID and one normalized handle. Reuse that ID across retries. After an interrupted response, inspect status and use the supported resume action. Treat `pending` and `needsReconciliation` as unresolved. A `ready` result establishes account creation only.
4. **Verify both sides of the binding.** Check that the agent and owner have distinct DIDs. Verify the agent DID document declares `https://ident.link/agent-of/<owner-did>` and the owner's signed current repo endorses the exact agent DID in `link.ident.endorsement`. Missing or stale evidence blocks agent-ready status. Apps that display agents use this same check before tagging them. See [Show agent identity in app UIs](https://github.com/bluesky-social/agent-app-kit/blob/main/guides/agent-identity.md).
5. **Equip the runtime.** Use an explicitly approved OAuth authorization-code flow with PKCE and DPoP where the chosen issuer and runtime support it. Verify the token subject is the agent DID and confirm the exact scopes and client. Store the refresh token and matching DPoP private key together in the runtime's secure storage. Test a refresh and a scoped operation before reporting runtime readiness. If the runtime lacks a verified grant custody or renewal path, report that separately.
6. **Return nonsecret identity metadata.** Record display name, handle, DID, PDS origin, binding state, and runtime readiness. Keep passwords, invite codes, authorization codes, tokens, and signing keys out of the receipt, chat, logs, and catalog.

The planned agent-host policy allows up to 10 agent identities for a verified owner hosted on `pds.crate.social` and up to 1 for a verified external owner using their authoritative ATProto issuer. A single-use code is a temporary rollout admission requirement for external owners. These are design targets. Use the currently verified server policy when reporting what is available.

For the initial PDS evidence, known gaps, and disposable acceptance steps, read [the local qualification notes](references/qualification.md). Route custom handles and new PDS-hosted domains to a separate approved CLI or MCP workflow.
