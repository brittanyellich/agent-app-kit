# Connect through MCP

Give the agent a tool named for an action the person understands, such as `save_article(url)`. Its result should identify the saved record and whether it was newly created or already present. Use a separately authorized tool for operations with different consequences, such as deleting a save.

```mermaid
sequenceDiagram
  participant C as Agent client
  participant M as MCP server
  participant I as MCP authorization server
  participant P as atproto PDS
  C->>M: Request protected tool access
  M-->>C: 401 with resource metadata location
  C->>I: Request authorization for MCP resource
  I-->>C: Issue resource-bound token after consent
  C->>M: Call save_article with MCP token
  M->>M: Check audience, scope and actor binding
  M->>P: Write with authorized atproto session
  P-->>M: Record URI and CID
  M-->>C: Return saved item
```

**Client to MCP.** For remote HTTP, publish protected-resource metadata identifying the authorization server. The client discovers that server, uses the authorization code flow with PKCE, and requests access for the MCP resource. Verify the token, audience, expiry and granted permissions on the server. Bind the resulting principal to the intended atproto account. [MCP authorization specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)

**MCP to atproto.** Establish the downstream session through atproto OAuth, with consent for the necessary collection and action. During account linking, bind the OAuth transaction to the signed-in MCP principal. On callback, store the verified atproto DID and session reference against that principal. Resolve the binding server-side for each call and reject a mismatched destination or missing grant. Use the SDK's session and DPoP handling for the PDS request. An MCP access token is intended for the MCP resource. Keep credentials server-side and use the downstream grant associated with the authenticated actor. In a Space, verify the destination, effective membership and allowed operation. [AT Protocol OAuth](https://atproto.com/specs/oauth) · [Shared board rehearsal](access.md)

**Read back the result.** Validate input, check for an existing save, and write under the selected DID. If the write outcome is uncertain, reconcile the original target before retrying. Read the returned record and compare the URL and owner. Test missing consent, a token issued for another audience, and a removed Space member. Each should fail at the corresponding boundary without disclosing private records.

For durable sign-in, keep the original client credential, restart the broker, force an upstream refresh, and read the same record again. Revoke the connector grant and repeat after another restart. Check the browser session separately. A fresh login skips the restore path. Run this first with disposable credentials, then against the provider whose renewal behavior you intend to support.
