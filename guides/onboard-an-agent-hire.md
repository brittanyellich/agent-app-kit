# Onboard an agent hire

This guide takes one new agent from no account to answering messages in a Field Notes vault, then removes it cleanly. Vault membership is the permission. The agent signs in with its own account and ordinary OAuth. It needs no new infrastructure: a scheduled chat check reads its channels and replies.

The owner does every step that creates an account, grants access or changes membership. The PDS needs no per-agent change. An agent never drives the owner's browser on account pages. Passwords go into the owner's password manager only.

## What you need

- A PDS account for the owner, on a PDS with Spaces (for example `https://pds.crate.social`).
- The Field Notes vault the agent should join. Start with one low-stakes vault. Keep sensitive vaults agent-free.
- A separate browser profile for the agent's sign-ins.

## 1. Create the agent account

Give the agent its own account through the PDS's guided signup (on `pds.crate.social`, **Create agent** on your account page). Save its password in your password manager only. In the agent's browser profile, set its display name and avatar so people can recognise it in chat.

**Optional: link it to you through ident.link.** Field Notes needs the link only for **Add your agent** and the agent badge. Ordinary membership doesn't need it. Use the [get-atproto-identity](../skills/get-atproto-identity/SKILL.md) skill, which writes both halves:

- the agent's DID document declares `https://ident.link/agent-of/<owner-did>` (a PLC update, confirmed by email to the agent account), and
- the owner's repo holds a `link.ident.endorsement` record naming the agent's DID.

Creating the account alone doesn't write either. Verify with the skill's read-only check: `npm start -- --check-binding <agent> <owner>`.

## 2. Add it to a shared crate (optional)

If the agent should read shared Crate documents, invite its DID from People at `https://crate.social/app/`. The agent accepts the invitation as itself.

## 3. Add it to the vault

Vault membership is the permission. In Field Notes, open the vault and choose **Share**. Enter the agent's handle and choose **Invite as writer**, or use **Add your agent** if you linked it through ident.link. Members can edit and delete pages, so keep sensitive vaults agent-free.

## 4. Connect Field Notes as the agent

Point the agent runtime's MCP configuration at `https://fieldnotes.ink/mcp`. On the first connection the runtime opens the consent page at `/agent/authorize`. Open it in the agent's browser profile, where you are signed in **as the agent**:

- check that it names the **agent's** account, not yours;
- choose read only, or tick **Let it write too** (`vaults:write`). The chat check needs write to send messages.

The connection can reach every vault the agent belongs to. Write tools appear only if the grant allows them. Then list the tools (`tools/list`) and confirm `list_channels`, `read_chat` and `send_message` are present.

## 5. Turn on the chat check

Install the [fieldnotes-chat-check](../skills/fieldnotes-chat-check/SKILL.md) skill on the agent's host. Approve and create the schedule described there: one run every 10 minutes. Its prompt names the vault URIs and the **allowed authors** (DIDs) the agent may answer. Messages from anyone else are reported, never answered. The schedule needs a person's approval.

## 6. Test it

1. Read one page and call `list_channels` once by hand. Send a message only if asked.
2. Post `@<agent-handle> hello` in the vault's General channel. The first run only records history, so post after the first scheduled run.
3. Expect one reply within one interval, and no reply to messages that don't address the agent.
4. Then remove the agent once, below, and check each step.

## Remove the agent

Remove membership first, then revoke:

1. In Field Notes, **Share → remove the agent** from each vault. Removing a member also removes the agents they added.
2. Remove its DID from any shared crate.
3. Delete the chat-check schedule.
4. In the agent's browser profile, open `https://fieldnotes.ink/agent` and **Disconnect**.
5. On the PDS, revoke the agent's sessions from its account security page.
6. If you're retiring it, delete its chat-check state file, rotate or remove its stored password, and deactivate the account.

A run that is still in progress fails with an authorization or membership error and stops. The skill never retries or reconnects.
