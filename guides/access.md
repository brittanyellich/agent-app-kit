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
