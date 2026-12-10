# Connect and test a Space

Adapted from Crate’s [Spaces and access walkthrough](https://crate.social/docs/spaces/).

Pick one operation to verify. For example, Planner saves a weekly reflection
in the owner’s notebook. On a shared board, a browser member might approve a
task and an invited agent might read that task through its connector.

1. Resolve the account DID and its authoritative PDS. Check which Space
   operations and OAuth scopes the provider supports. Show the intended Space
   and its purpose before setup. When reusing a Space, verify its owner, type,
   key, and policy.
2. If you need to create a Space, use a stable target. When a create request
   times out, look up the same target and verify its descriptor before
   retrying. If you cannot verify the result, keep the target for later
   reconciliation.
3. Have an authorized manager grant the intended participant DID the role
   needed for the operation. When accepting an invitation, verify the
   authenticated DID, Space, and current invitation. Have the browser user
   and agent authorize separate sessions with only the supported actions and
   collections they need.
4. Perform the operation with disposable data and read it back through the
   app. Verify record authorship against the authenticated DID. Check that
   an uninvited account cannot read the record. Restart the app and verify
   that both actors still reach the same record after any required consent.
5. Revoke one grant and check what the other actor can still do. After
   membership removal, check fresh access and repeat with an already-issued
   credential to measure when denial takes effect. Revoke temporary grants and
   remove disposable data and memberships after the rehearsal.

Member-list policies restrict who can read a Space. Crate’s Chat design uses
plaintext at the application layer. Check the chosen implementation’s storage
and encryption behavior before describing its privacy guarantees. Keep
invitation values, private record IDs, and setup receipts out of public logs.

## Verify a Planner notebook

On a compatible PDS, use Crate’s published [Create or Connect a Space Skill](crate-skills.md)
with the `social.crate.planner.notebook` template and the key `weekly`.
Choose `connect` to verify an existing notebook. Use `create` after the
owner approves that exact Space and the PDS can issue the required grant.
If creation returns an uncertain result, use `connect` on the same target
before retrying. Use separate workflows to establish membership and authorize
an agent session.

[Data and access rehearsals](access.md) · [AT Protocol OAuth](https://atproto.com/specs/oauth) · [Lexicon](https://atproto.com/specs/lexicon)
