# Design data and access

Start with one sentence, such as “An invited agent can add a task to my board.” Identify four things separately: who can find the app, who can read the task, who may change it, and which identity should appear as the actor. A public website can introduce an app whose records live in member-only Spaces.

| Example | Data and participants | Decision to bring to the builder |
| --- | --- | --- |
| Save for later | Public records in each saver’s repo | Should anyone be able to see what I saved? |
| Planner | One person's notebook Space | Is an assistant operating under the owner's delegated authority? |
| Projects | A board Space with a person and named agent identities | Which tasks may an agent update under its own identity? |
| Chat | Shared Space with multiple people and agents | Can each reader identify the authenticated sender? |
| Book club | A Space associated with an ATmosphere group | Which group role grants which Space membership, and what happens on departure? |
| Family photos (fictional) | Invitation-only distribution and member-only albums | Who can invite relatives, upload images, or open the original image bytes? |

## Rehearse a shared board

Use a disposable board, a human owner, an agent with a separate DID, and an uninvited account. A DID is an account's stable identifier. Resolve the owner's personal data server (PDS) and confirm that its deployed version supports the Space operations, policy, and scoped authorization your app needs. Record that version when sharing results.

1. Discover or create the Space. Verify its owner, type, key and membership policy. If creation times out, look up that same target before retrying.
2. Have the owner invite the agent DID with the role needed for one task. Bind acceptance to that DID and Space. Sign the agent in separately and grant only the actions and collections required.
3. Have the agent add a disposable task. Capture its record identifier and read it back as the owner. Verify attribution against the authenticated actor. A writer-supplied display name cannot establish identity.
4. Try reading the same task as the uninvited account. Expect denial without task content. Remove the agent and repeat with fresh authorization. Also test an already-issued credential and document its lifetime.
5. For a book club, repeat the test after a member leaves the group. Specify how the app reconciles group roles with Space membership. For photos, apply the same read check to thumbnails and original media.

The planner's notebook setup, agent membership, and group membership are distinct operations. Check the implementation available to your users before promising them a hosted workflow. [Crate Spaces walkthrough](https://crate.social/docs/spaces) · [AT Protocol Spaces](https://atproto.com/specs/spaces) · [Crate Planner](https://github.com/brittanyellich/crate-planner)

For a group-based app, rehearse with two groups on the same host. Try both founders against both Spaces. Each founder should be able to read only their own group's private records. Check group discovery, consent to join, membership readback, and effective Space access individually. After removal, test a fresh sync separately from content already cached on a device. [Collective group rehearsal](https://github.com/brittanyellich/collective-social/pull/2)

## Create a private Space owned by a group

Use this for records that should stay with the group when a steward changes,
such as a club's reading list. Start with an existing group and a steward who
can create Spaces. Resolve the group DID and use its `#atproto_pds` endpoint to
discover the Group Host and OAuth issuer. Check the deployed host's version
and supported routes. [Group Host API](https://github.com/bluesky-social/group-host/blob/main/docs/reference/api.md)

1. Pick a stable Space type and key for the app. The target is
   `at:space/<group-did>/<space-type>/<key>`. Resolve the type's Lexicon and
   check whether the host can use it in a scoped grant. Look up that exact Space
   before creating it, and look it up again if creation times out.
2. Have the steward sign in as themselves at the host and approve the group's
   action. For an app integration, use the host's group OAuth flow with
   `manage=create` for the Space type. Verify that the grant subject is the
   group DID and that the approving member has Space creation permission.
   [Group Host sign-in](https://github.com/bluesky-social/group-host/blob/main/docs/design/signing-in.md)
3. On hosts that support it, call `com.atproto.space.createSpace` as the group
   with `spaceType`, `skey` and an `org.atgrp.policy` with `publicRead: false`.
   Grant read access to the intended existing roles. Grant only the
   collection actions the writing role needs. A role's own-repo write
   permission differs from permission to act as the group.
   [Group Host Space policies](https://github.com/bluesky-social/group-host/blob/main/docs/design/spaces.md)
4. Read back the address and effective policy. Obtain a separate grant scoped
   to the app's record operations and write one throwaway record as the group.
   Read it as an intended member, retry without duplicating the record, and
   check that an outsider and a removed member are denied using fresh
   authorization. Keep the credential from a successful member read and retry
   that read after removing the member, while the credential is still valid
   and the Space policy is unchanged. Record when denial takes effect on the
   deployed Group Host. Projects exercises this pattern with a disposable
   personal Space. Clean up the throwaway record and revoke the test grant.
   [Projects integration guide](https://github.com/brittanyellich/crate-projects/blob/main/docs/building-with-spaces.md)

If the target host lacks these capabilities, record which step is unavailable
and rehearse on a compatible disposable host. A personal PDS Space has a
different authority. Public group discovery and member sign-in establish
different capabilities from writing as the group.

## Rebuild a derived view

When an index fills missing fields from defaults, test an older record with an absent value and a record with an explicit value that matches yesterday's default. Change the default, rebuild the index from source records, and read both back. An explicit personal choice should survive. If the stored representation erased the distinction, document that ambiguity before migrating existing data.

## Offer an activity to members of an existing group

A group can define who may join a league while each person decides whether to participate. Keep the group DID, league identifier, and participation decision separate. The Groups spec pairs a group-issued membership with the member's confirmation. Verify effective membership with the deployed host. Check which schema and discovery capabilities it actually serves. [Membership](https://atmospheregroups.org/spec/lexicons/org-atgrp-membership/) · [Confirmation](https://atmospheregroups.org/spec/lexicons/org-atgrp-confirmation/)

In the creator's group picker, distinguish membership from authority to create a group-owned Space. On sign-in, show eligible people a minimal invitation. Accepting the invitation rechecks current eligibility and creates one participation record even if the client retries. Opening a link or viewing the invitation leaves the person outside the league. The group's Space index is host-maintained. [Space index](https://atmospheregroups.org/spec/lexicons/org-atgrp-space/)

Rehearse with a creator, an eligible person who has yet to accept, a participant, and an outsider holding a forwarded link. Only the participant and authorized creator should see private activity. Remove the participant from the group and check both the app and a direct Space read with the previous credential. A group-wide read role would disclose league content before opt-in. Verify that the host can enforce both current group membership and league participation before using that policy for private content.
