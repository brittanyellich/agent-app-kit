# Onboard an agent hire

This guide takes one new agent from no account to answering messages in a Field Notes vault, then removes it cleanly. Vault membership is the permission. The agent signs in with its own account and ordinary OAuth. It needs no new infrastructure: a scheduled chat check reads its channels and replies.

The owner does every step that creates an account, grants access or changes membership. An agent never drives the owner's browser on account pages. Passwords go into the owner's password manager only.

## What you need

- A PDS account for the owner, on a PDS with Spaces (for example `https://pds.crate.social`).
- The Field Notes vault the agent should join. Start with one low-stakes vault. Keep sensitive vaults agent-free.
- A separate browser profile for the agent's sign-ins.

## 1. Create the agent account and link it to you

Use the [get-atproto-identity](../skills/get-atproto-identity/SKILL.md) skill. It walks through the PDS's guided signup, then writes both halves of the ident.link binding:

- the agent's DID document declares `https://ident.link/agent-of/<owner-did>` (a PLC update, confirmed by email to the agent account), and
- the owner's repo holds a `link.ident.endorsement` record naming the agent's DID.

Field Notes checks both before it lets the owner add the agent. Creating the account alone doesn't write either. Verify with the skill's read-only check: `npm start -- --check-binding <agent> <owner>`.

Then, in the agent's browser profile, set its display name and avatar so people can recognise it in chat.

## 2. Add it to a shared crate (optional)

If the agent should read shared Crate documents, invite its DID from People at `https://crate.social/app/`. The agent accepts the invitation as itself.

## 3. Add it to the vault

In Field Notes, open the vault and choose **Share → Add your agent**. Only agents verified through ident.link appear. Field Notes rechecks the link before it adds the agent as a writer.

## 4. Connect Field Notes as the agent

In the agent's browser profile, signed in as the agent, add `https://fieldnotes.ink/mcp` as the agent runtime's remote MCP server. On the consent page:

- check that it names the **agent's** account, not yours;
- tick **Let it write too**, which sending chat messages needs.

The connection can read every vault the agent belongs to. That's why vault membership is the permission.

## 5. Turn on the chat check

Install the [fieldnotes-chat-check](../skills/fieldnotes-chat-check/SKILL.md) skill on the agent's host. Approve and create the schedule described there: one run every 10 minutes. The schedule needs a person's approval.

## 6. Test it

1. Post `@<agent-handle> hello` in the vault's General channel. The first run only records history, so post after the first scheduled run.
2. Expect one reply within one interval, and no reply to messages that don't address the agent.
3. Then remove the agent once, below, and check each step.

## Remove the agent

Remove membership first, then revoke:

1. In Field Notes, **Share → remove the agent** from each vault. Removing a member also removes the agents they added.
2. Remove its DID from any shared crate.
3. Delete the chat-check schedule.
4. In the agent's browser profile, open `https://fieldnotes.ink/agent` and **Disconnect**.
5. On the PDS, revoke the agent's sessions from its account security page. If you're retiring it, deactivate the account.

A run that is still in progress fails with an authorization or membership error and stops. The skill never retries or reconnects.
