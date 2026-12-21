# Onboard an agent hire

This guide takes one new agent from no account to answering messages in a Field Notes vault, then removes it cleanly. Vault membership is the permission. The agent signs in with its own account and ordinary OAuth. It needs no new infrastructure: a scheduled chat check reads its channels and replies.

The owner does every step that creates an account, grants access or changes membership. The PDS needs no per-agent change. An agent never drives the owner's browser on account pages. Passwords go into the owner's password manager only.

## What you need

- A PDS account for the owner, on a PDS with Spaces (for example `https://pds.crate.social`).
- The Field Notes vault the agent should join. Start with one low-stakes vault. Keep sensitive vaults agent-free.
- A separate browser profile for the agent's sign-ins.
- [atproto-agent-skills](https://github.com/montoulieu/atproto-agent-skills) (`atagent`, Node 24+) for the agent's general atproto work. Field Notes keeps its own MCP for vault work.

## 1. Create the agent account

Give the agent its own account through the PDS's guided signup (on `pds.crate.social`, **Create agent** on your account page). Save its password in your password manager only. In the agent's browser profile, set its display name and avatar so people can recognise it in chat.

**Optional: link it to you through ident.link.** Field Notes needs the link only for **Add your agent** and the agent badge. Ordinary membership doesn't need it. The link has two public halves:

- the agent's DID document declares `https://ident.link/agent-of/<owner-did>` (a PLC update, confirmed by email to the agent account), and
- the owner's repo holds a `link.ident.endorsement` record naming the agent's DID.

Creating the account alone doesn't write either. Two tools cover this, and they overlap only partly:

| | [get-atproto-identity](../skills/get-atproto-identity/SKILL.md) | `atagent` [atproto-identity](https://github.com/montoulieu/atproto-agent-skills/tree/main/skills/atproto-identity) |
| --- | --- | --- |
| Agent's declaration | Writes it (bundled linking flow, email-confirmed) | Doesn't write it, by design |
| Owner's endorsement | Writes it (create-only grant) | Writes it from an owner sign-in with `--write link.ident.endorsement` |
| Check the link | `npm start -- --check-binding <agent> <owner>` | `atagent agent <agent>` reports `confirmed` |

**Use get-atproto-identity to make the link** on the owner's machine. It's the only one that writes both halves, and it keeps the owner's endorsement grant out of the agent's `atagent` sign-ins. Afterwards, let the agent check the link itself with `atagent agent <agent>`.

## 2. Add it to a shared crate (optional)

If the agent should read shared Crate documents, invite its DID from People at `https://crate.social/app/`. The agent accepts the invitation as itself.

## 3. Add it to the vault

Vault membership is the permission. In Field Notes, open the vault and choose **Share**. Enter the agent's handle and choose **Invite as writer**, or use **Add your agent** if you linked it through ident.link. Members can edit and delete pages, so keep sensitive vaults agent-free.

## 4. Connect Field Notes as the agent

Point the agent runtime's MCP configuration at `https://fieldnotes.ink/mcp`. On the first connection the runtime opens the consent page at `/agent/authorize`. Open it in the agent's browser profile, where you are signed in **as the agent**:

- check that it names the **agent's** account, not yours;
- choose read only, or tick **Let it write too** (`vaults:write`). The chat check needs write to send messages.

The connection can reach every vault the agent belongs to. Write tools appear only if the grant allows them. Then list the tools (`tools/list`) and confirm `list_channels`, `read_chat` and `send_message` are present.

## 5. Give it the general atproto tools

Field Notes covers vault work. For everything else (looking people up, reading records, finding apps from their published Lexicons and [agentapps.at](https://agentapps.at), working in Spaces) the agent uses `atagent`.

Agents that share one computer user would otherwise share `atagent`'s sign-ins and write log, so give each one its own state directory:

```json
{
  "mcpServers": {
    "atagent": {
      "command": "node",
      "args": ["/path/to/atproto-agent-skills/cli/dist/atagent.mjs", "mcp"],
      "env": { "ATAGENT_HOME": "/Users/<you>/.local/state/atagent-<agent-handle>" }
    }
  }
}
```

Use the same `ATAGENT_HOME` when you run `atagent` by hand for this agent. Never point two agents at one directory.

When the agent first needs its account, it runs `atagent login <agent-handle>` with the least permissions the task needs (`atagent scope` previews them). Approve the page in the **agent's** browser profile, signed in as the agent, and refuse it if it asks for more than was described. Confirm with `atagent status`. A sign-in lasts about two weeks.

## 6. Turn on the chat check

Install the [fieldnotes-chat-check](../skills/fieldnotes-chat-check/SKILL.md) skill on the agent's host. Approve and create the schedule described there: one run every 10 minutes. Its prompt names the vault URIs and the **allowed authors** (DIDs) the agent may answer. Messages from anyone else are reported, never answered. The schedule needs a person's approval.

## 7. Test it

1. Read one page and call `list_channels` once by hand. Send a message only if asked.
2. Post `@<agent-handle> hello` in the vault's General channel. The first run only records history, so post after the first scheduled run.
3. Expect one reply within one interval, and no reply to messages that don't address the agent.
4. Then remove the agent once, below, and check each step.

## Remove the agent

Remove membership first, then revoke:

1. In Field Notes, **Share → remove the agent** from each vault. Removing a member also removes the agents they added.
2. Remove its DID from any shared crate.
3. Delete the chat-check schedule.
4. In the agent's browser profile, open `https://fieldnotes.ink/agent` and **Disconnect**. Then end its `atagent` sign-in: `ATAGENT_HOME=<its directory> atagent logout`.
5. On the PDS, revoke the agent's sessions from its account security page.
6. If you're retiring it, delete its chat-check state file and its `ATAGENT_HOME` directory, rotate or remove its stored password, and deactivate the account.

A run that is still in progress fails with an authorization or membership error and stops. The skill never retries or reconnects.
