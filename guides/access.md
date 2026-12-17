# Design data and access

Start with one sentence, such as “An invited agent can add a task to my board.” Identify four things separately: who can find the app, who can read the task, who may change it, and which identity should appear as the actor. A public website can introduce an app whose records live in member-only Spaces.

Public repository records can be copied by anyone. [OAuth](https://atproto.com/guides/auth) limits the actions a client can take on someone's behalf. For member-only data, [check Space support](spaces-walkthrough.md) before writing. [Spaces](https://atproto.com/guides/spaces) control access to the whole Space. If two items need different audiences, use separate Spaces. If a required Space is unavailable, stop and explain why.

Store the account's DID as its stable identifier. Resolve the current handle for display and the current Personal Data Server (PDS) endpoint for requests.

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

The planner's notebook setup, agent membership, and group membership are distinct operations. Check the implementation available to your users before promising them a hosted workflow. [Connect and test a Space](spaces-walkthrough.md) · [AT Protocol Spaces](https://atproto.com/specs/space) · [Crate Planner](https://github.com/brittanyellich/crate-planner)

For a group-based app, rehearse with two groups on the same host. Try both founders against both Spaces. Each founder should be able to read only their own group's private records. Check group discovery, consent to join, membership readback, and effective Space access individually. After removal, test a fresh sync separately from content already cached on a device. [Collective group rehearsal](https://github.com/brittanyellich/collective-social/pull/2)

## Create a private Space owned by a group

Use this for records that should stay with the group when a steward changes,
such as a club's reading list. The group is the Space authority. An admin
signs in as themselves at the Group Host and approves the app's OAuth session
as the group.

### Prepare the group and test accounts

1. Start with an existing group and an admin whose role grants `space.create`.
   Resolve the group DID, follow its `#atproto_pds` service endpoint, and use
   the authorization server advertised by that host. Check the deployed
   version and supported policies. [Group Host API](https://github.com/bluesky-social/group-host/blob/71a4abbfae8de45af217a2c23f1abb6a46a0fbc5/docs/reference/api.md)
2. Sign in as the admin with their personal account. Use separate personal
   accounts on Spaces-capable PDSes for the member and outsider checks.
   A group-only host such as `groups.grain.social` can return HTTP 501 from
   `com.atproto.server.createAccount` for personal signup. Register the test
   accounts on a personal PDS that supports the required Space and OAuth
   operations. Obtain an invite code if that PDS requires one. A
   Bluesky-hosted personal PDS implements
   `com.atproto.space.getDelegationToken`, which supports the member side
   of the credential flow. Verify a live read separately using the member's
   delegation token and a credential from the Space authority.
   [Space sync guide](https://atproto.com/guides/space-sync)
3. Pick a Space type whose published Lexicon resolves on the host and a stable
   record key. Use the same target throughout discovery, creation, and
   readback. Its address is `at:space/<group-did>/<space-type>/<key>`.

### Publish the Space type before reader consent

In the hosted rehearsal, the Bluesky OAuth issuer rejected a concrete
`space:` scope for an unpublished Space type before showing a sign-in page.
The callback returned `invalid_scope` with “Unable to retrieve space
declarations.” The Group Host accepted the same unpublished type in its
admin flow. Verify that the reader's issuer can resolve every concrete type
in the requested scope.

1. Publish a `com.atproto.lexicon.schema` record in the namespace publisher's
   repo, using the Space type NSID as the record key. In `defs.main`, use
   `type: "space"`, the expected key rule (for example `key: "any"`), a
   human-readable `title`, and `collections` listing the record NSIDs.
   For OAuth publication, request
   `repo:com.atproto.lexicon.schema?action=create&action=update` on the
   publisher's own account in addition to the base `atproto` scope.
2. Publish a DNS TXT record at `_lexicon.<reversed NSID authority>` with
   value `did=<publisher DID>`. For `org.example.reading.room`, the
   synthetic DNS name is `_lexicon.reading.example.org`. Resolve the Space
   type with `@atproto/lex-resolver` and compare the returned definition with
   the one you published. [Publishing Lexicons](lexicons.md) ·
   [Space type definition](https://atproto.com/specs/lexicon#space-type)
3. If the issuer looked up the type before it was published, allow about
   five minutes for the cached failure to expire on the Bluesky issuer
   observed in this rehearsal. Start a fresh authorization request once
   resolution succeeds and the cache has had time to expire.

### Approve a loopback client as the group

1. Configure an atproto OAuth SDK public loopback client with a redirect such
   as `http://127.0.0.1:18791/callback`. Keep the browser and listener on the
   same machine. Use the SDK's loopback client metadata builder with the
   exact redirect and scope. Keep the OAuth transaction state, PKCE verifier,
   and DPoP key available to the callback. Start the listener before opening
   the approval page.
2. Use the group DID as the subject when calling the SDK's authorization
   method (for example, `client.authorize(groupDid, { scope })`). The SDK
   sends a pushed authorization request (PAR) to the discovered issuer and
   returns a browser URL for that request. Open the URL promptly. The
   reference host expires pushed requests after five minutes. If it expires,
   start a fresh authorization request and use its new URL.
3. On Grain's console, sign in as the admin's personal account, select the
   intended group in the group picker, and choose **Sign it in as** that
   group. Leave the callback listener running until the browser returns.
4. Pass the callback query parameters to the SDK's callback handler. Verify
   the returned session subject is the group DID and inspect the granted
   scope. The Group Host can narrow scope based on the approving member's
   roles even when approval succeeds. If the app requires an admin, verify
   the approving member and their effective permissions before keeping the
   session. Use the SDK's authenticated request handler for XRPC.
   [Group Host sign-in](https://github.com/bluesky-social/group-host/blob/71a4abbfae8de45af217a2c23f1abb6a46a0fbc5/docs/design/signing-in.md) ·
   [Grain's group connection flow](https://github.com/grainsocial/grain/blob/51432cde78bb38ab5aa5fabc051fc5643190e29a/docs/groups.md#connecting-a-group)

Build the Space scope before starting authorization. The authority and key
limit it to one target. Use a separate, collection-scoped entry when the app
seeds a record whose collection differs from the Space type. This synthetic
example builds the scope string passed to the OAuth SDK:

```js
const groupDid = 'did:example:reading-group'
const spaceType = 'org.example.reading.room'
const skey = 'reading-list'
const collection = 'org.example.reading.entry'
const target = `authority=${groupDid}&skey=${skey}`
const scope = [
  'atproto',
  `space:${spaceType}?${target}&action=read&manage=create&manage=update`,
  `space:${spaceType}?${target}&collection=${collection}&action=create`,
].join(' ')
```

| Scope entry | Use |
| --- | --- |
| `action=read` | Verify the Space and its policy or explicit member list. |
| `manage=create` | Create the Space. The approving role needs `space.create`. |
| `manage=update` | Change policy or add and remove explicit members when the policy supports it. Request this for membership testing and check that the role may configure the Space. |
| `manage=delete` | Delete a disposable Space when teardown requires it. Request it only for authorized cleanup. Deletion is permanent. |
| `collection=…&action=create` | Seed a record as the group in the named collection. Omit this entry for a create-and-inspect run. |

### Create, inspect, and verify the Space

1. Call `GET /xrpc/com.atproto.space.getSpace?space=…` with the group's
   read grant. Verify any existing Space has the intended policy before
   reuse. Investigate authentication and scope errors before treating a
   failed lookup as absence.
2. Call `POST /xrpc/com.atproto.space.createSpace` with `spaceType`, `skey`,
   and the policy supported by the host. A hosted Group Host v0.14.0
   rehearsal used this private, explicit member-list policy:

   ```json
   {
     "spaceType": "org.example.reading.room",
     "skey": "reading-list",
     "policy": {
       "$type": "com.atproto.memberspace.policy",
       "publicRead": false,
       "publicWrite": false,
       "publishPolicy": false,
       "publishMembers": false
     }
   }
   ```

   This Group Host implementation keeps memberspaces outside its group
   Space index. For the role-based policy below, use `unlisted: true`
   to omit it from the index. The host still publishes that policy within
   the Space. Choose the explicit member-list policy when both the policy
   and member list should stay unpublished.
   [Group Host Space policies](https://github.com/bluesky-social/group-host/blob/71a4abbfae8de45af217a2c23f1abb6a46a0fbc5/docs/design/spaces.md)
3. Compare the returned `space` with the exact target. Call `getSpace`
   with the group session and check the effective policy. The hosted
   rehearsal read back the expected policy and an empty
   `com.atproto.memberspace.listMembers` result. An unauthenticated
   `getSpace` returned `401 AuthMissing`; use an outsider's signed
   read against an existing record to verify the privacy boundary.
4. For an explicit member list, add a disposable reader with
   `com.atproto.memberspace.putMembers` and
   `{ space, members: [{ did: memberDid, read: true, write: false }] }`.
   Check `listMembers` after the change. To remove the reader, call
   `com.atproto.memberspace.removeMembers` with
   `{ space, dids: [memberDid] }`. For a role-based Space, use the
   group's membership and role workflow.
5. If seeding a record, use the collection-scoped grant and verify a fresh
   signed read as the invited member. Compare content, URI, author DID,
   and CID. Compare fresh access for an outsider and for the removed reader.
   Test the reader's previously issued credential separately and record
   when denial takes effect. Revoke the test app grant after the rehearsal.
   [Kit acceptance scenarios](../docs/example-acceptance.md#exercise-space-renewal-and-discovery-separately)

### Retry a seed write after `ScopeMissing`

The hosted rehearsal's first seed write returned `403 ScopeMissing`. The
admin re-approved the app with `collection=social.crate.experimental.document`
and `action=create` for the same group authority and `skey`. With that grant,
the app created one README record as the group and read it back via
`com.atproto.space.listRecords`. Use your app's published record collection
in the scope example above. Check the returned grant before retrying. If a
previous write's outcome is uncertain, reconcile its original record key
before making another write.

### Verify an invited reader independently of group membership

After the Space type resolved, the hosted rehearsal's named reader signed
in, found the private Space, and opened the seeded document. After the
admin called `com.atproto.memberspace.removeMembers`, the Space disappeared
from that reader's discovery on refresh. The reader's group membership
was unchanged. Check a fresh direct read and the behavior of a
previously issued credential separately from directory disappearance.

### Troubleshoot group Space setup

| Symptom | Check |
| --- | --- |
| Approval link expires or the console rejects the request | Generate a fresh PAR URL, confirm the issuer, and keep the loopback listener running until callback. |
| The group is missing from the picker or the session subject is wrong | Check the login hint, the selected group, its host, and the signed-in admin's membership. Stop if the returned DID differs from the intended group. |
| Reader OAuth returns `invalid_scope` before sign-in | Verify the published Space declaration and DNS lookup. Allow the issuer's cached failure to expire, then start a fresh authorization request. |
| Approval succeeds and a call returns `ScopeMissing` | Inspect the granted scope, including target authority, key, collection, and action. If a seed write lacks its collection grant, re-approve with that collection and the original authority and key. |
| `NotAuthorized` or `Forbidden` | Check the approving member's current roles and the Space policy for the specific operation. |
| `UnsupportedPolicy` or `PolicyMismatch` | Check the deployed host's supported policy types and use the member-list methods only for a memberspace. |
| Create times out or returns `SpaceAlreadyExists` | Read the same address and compare its policy before retrying. Keep the original key. |

### Example private role policy

This request gives a fictional group's existing `member` and `admin` roles
read access. The admin role can create reading entries as the group when its
app grant also covers that collection and operation. Substitute your app's
published Space type and collection.

```json
{
  "spaceType": "org.example.reading.room",
  "skey": "reading-list",
  "policy": {
    "$type": "org.atgrp.policy",
    "publicRead": false,
    "unlisted": true,
    "grants": [
      { "role": "member", "read": true },
      {
        "role": "admin",
        "read": true,
        "permissions": [
          "space:org.example.reading.room?collection=org.example.reading.entry&action=create"
        ]
      }
    ]
  }
}
```

See the [policy Lexicon](https://github.com/bluesky-social/group-host/blob/71a4abbfae8de45af217a2c23f1abb6a46a0fbc5/lexicons/org/atgrp/policy.json)
and the kit's [signed Space readback rehearsal](../docs/example-acceptance.md#exercise-space-renewal-and-discovery-separately).

## Rebuild a derived view

When an index fills missing fields from defaults, test an older record with an absent value and a record with an explicit value that matches yesterday's default. Change the default, rebuild the index from source records, and read both back. An explicit personal choice should survive. If the stored representation erased the distinction, document that ambiguity before migrating existing data.

## Offer an activity to members of an existing group

A group can define who may join a league while each person decides whether to participate. Keep the group DID, league identifier, and participation decision separate. The Groups spec pairs a group-issued membership with the member's confirmation. Verify effective membership with the deployed host. Check which schema and discovery capabilities it actually serves. [Membership](https://atmospheregroups.org/spec/lexicons/org-atgrp-membership/) · [Confirmation](https://atmospheregroups.org/spec/lexicons/org-atgrp-confirmation/)

In the creator's group picker, distinguish membership from authority to create a group-owned Space. On sign-in, show eligible people a minimal invitation. Accepting the invitation rechecks current eligibility and creates one participation record even if the client retries. Opening a link or viewing the invitation leaves the person outside the league. The group's Space index is host-maintained. [Space index](https://atmospheregroups.org/spec/lexicons/org-atgrp-space/)

Rehearse with a creator, an eligible person who has yet to accept, a participant, and an outsider holding a forwarded link. Only the participant and authorized creator should see private activity. Remove the participant from the group and check both the app and a direct Space read with the previous credential. A group-wide read role would disclose league content before opt-in. Verify that the host can enforce both current group membership and league participation before using that policy for private content.
