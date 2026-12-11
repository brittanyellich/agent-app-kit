---
name: create-or-connect-a-space
description: Create or connect an owner's private ATProto personal Space for a reviewed template on a compatible PDS.
---

Use a reviewed personalspace template and the owner's verified DID, HTTPS PDS
origin and exact Space key. For the hosted Planner weekly notebook use
`social.crate.planner.notebook` with key `weekly`. Ask which key to use when the
application has not specified one. Keep the Space URI and receipt private.

From the installed Skill directory, use Python 3, Node.js 22 or newer, and
npm. Install the lockfile dependencies without running package scripts.
Create the receipt directory with mode 0700, then run the local review.

```sh
npm ci --ignore-scripts --no-audit --no-fund
python3 scripts/setup.py /absolute/path/to/reviewed-package \
  https://pds.example OWNER_DID SPACE_KEY connect /private/directory/receipt.json
```

Use `create` only after the owner chooses to create this exact Space. The
review opens on loopback and also prints a URL for manual opening. Confirm
the operation there, then open the OAuth consent URL printed in the terminal.
Check the DID, Space key and requested permission before allowing consent.

Connect verifies the exact descriptor and requests only `read_self`. Create
adds only `manage=create`, checks absence, attempts creation once, and
verifies the resulting descriptor. If the outcome is uncertain, run
`connect` for the same target first. If verification remains unavailable,
stop and retain the original target. Connect does not provision an App,
share membership, read records, or grant an agent access.

This setup accepts PLC identities and a PDS that serves its own ATProto
OAuth issuer. If the host cannot issue the exact grant or verify the
descriptor, stop before any Space write. The browser review and OAuth
session are short-lived. Only the private receipt is saved.
