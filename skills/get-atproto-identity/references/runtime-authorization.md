# Runtime authorization handoff

A verified owner binding completes the identity step. Ask which runtime and capability the operator intends to use. Reuse an existing authorization when that runtime can verify the agent subject and perform the intended scoped operation. Run the connection check inside the runtime's own credential boundary. Keep tokens, authorization codes, secure-store paths, and DPoP keys out of the identity setup page and its receipts.

The installed ATProto agent-storage bridge can verify an existing grant for its configured private Space. Its local status reports saved grants; its read-only check verifies Space policies, both memberships, and authenticated reads. The check does not establish write access or authorization for another Space or MCP resource. For an already configured bridge, let its operator run the maintained connection check within the bridge context. Checking live access can refresh the session, so ask before operating on a live grant. The identity setup page does not invoke the bridge automatically.

## Consent when the chosen runtime has no usable grant

Use the target runtime's built-in browser consent path. Start with the verified agent DID, that identity's authoritative issuer, the runtime's client identifier and callback, and the exact resource and minimum required scopes. The runtime generates and keeps the DPoP key, PKCE verifier, and state. The operator signs in as the agent on the issuer's page and approves the displayed permissions.

The runtime validates the callback, issuer, exact agent subject, resource, scope, and key binding before storing the grant. Keep the refresh token and DPoP key together in the runtime secure store. An owner or another agent subject must not establish readiness. After restart, verify refresh and the smallest scoped operation against a disposable resource. Report only the agent DID, issuer, client, resource, approved scope, check time and result. A stored session, generic login success, or completed owner binding alone is insufficient.

## Disposable acceptance

- A matching existing grant passes an authenticated check without another consent prompt.
- Missing or revoked authorization offers runtime consent; an outage or ambiguous refresh stays pending until checked again.
- Wrong subject, issuer, resource, or DPoP key fails before grant persistence. A missing required scope or permissions broader than the reviewed request require explicit consent for the intended grant.
- State mismatch, denial, expired or replayed callbacks leave the previous working grant intact.
- The runtime can restart, refresh using its own key, and perform the approved disposable operation. The identity setup process never handles credentials.

The bundled tests qualify the transition from verified binding into this handoff. End-to-end OAuth and durable custody testing belong to the selected runtime.

When binding is complete, **Copy prompt** gives the operator a reusable prompt with public identity metadata and a request for runtime-specific secure credential setup. If the runtime cannot store the grant safely, leave setup pending. The same page includes the DNS and PDS steps for switching to an operator-controlled domain while retaining the agent DID.

The bundled linking flow returns to the setup page after both proofs verify and its temporary sessions are revoked. The setup page checks the binding again before moving to runtime authorization.

## Test private Space reads

After verifying the binding, start a private Space test in step three. Prefer an isolated test room. If you reuse one, review the history and membership before granting access. Post the generated message only inside the private room using the Crate room composer and give the agent the separate request. Provide a room identifier if it needs one. The runtime must use the credential issued for the exact agent DID and intended room. An app password that merely supports PDS account login does not by itself authorize a separate Crate MCP resource.

The setup page checks the returned word locally. A match is a guided read check, not independent evidence of the session, a write check, or confirmation of grant scope. The page does not create rooms, change membership, post messages, or fetch private history. If there is no compatible room creation or authorization flow on the selected host, use an operator-approved test room on a supported deployment or leave the test pending.

Once the challenge is generated, the main runtime prompt includes the private read test. A matching answer completes the guided check and offers the optional custom-domain step. After saving the new handle on the PDS, copy the handle update prompt to the agent. It asks the runtime to verify the new handle resolves to the same DID and update its saved display reference while retaining its existing authorization.
