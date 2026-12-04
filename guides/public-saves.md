# Follow an article and a book in Tabhoard

“Save this article and add *A Wizard of Earthsea* to my reading list.” Suppose the reader has chosen public saves in their own repo. Interest is enough to save an item. A review, rating, or recommendation would express something different.

| Action | Native representation | What the tool needs to resolve |
| --- | --- | --- |
| Save an article | A Semble `network.cosmik.card` with type `URL`, the article URL and tagged `network.cosmik.card#urlContent` containing that URL | Check whether this reader already saved the link. A movie or other web resource can use the same URL path. |
| Save a book | A BookHive `buzz.bookhive.book` with title, authors, catalog `hiveId`, creation time and status `buzz.bookhive.defs#wantToRead` | Resolve the catalog match first. Ask about ambiguous editions. If a matching library entry exists, retain its reading progress, status and review. |

Follow one save: the MCP server authorizes the reader, validates the item, and writes the native record to the reader’s PDS. Use the returned AT URI to read the record back. A public AppView can list the two collections for that DID, follow pagination, and project each row into a label, destination, and source record URI. Grouping by title would collapse distinct editions or unrelated articles. A cached view should update when the source record changes or disappears.

A page showing *all* native saves can discover them by collection. A page showing *only saves made here* needs a way to remember that selection, such as references to the native records. Ask the builder which page they intend before introducing another collection.

[Tabhoard](https://tabhoard.at/) uses the all-native-saves approach. Its signed-out page at `/u/{did}` reads the user's PDS on demand, including Semble URL cards and BookHive books currently marked Want to Read. An existing reviewed book retains its original record and can therefore stay off the page. The MCP endpoint at `https://tabhoard.at/mcp` exposes `save_url`, `save_book`, and `list_saves`. Saving a URL also creates or reuses the named Semble collection **Tabhoard** and links the card to it. If linking fails after the card is saved, repeat the save to complete membership. The public view still includes URL cards saved elsewhere. Each create uses the observed repo commit as a precondition and rescans after a conflict or uncertain response.

The app handoff reports disposable-PDS tests for pagination, existing saves, conflicts, and signed-out reads using the SDK reference CLI. The [production deploy check](https://github.com/brittanyellich/tabhoard/actions/runs/47444053079) verifies the landing page, health, and MCP discovery on the canonical domain. A real account save and readback through both native AppViews is a separate acceptance check. [Semble card schema](https://github.com/cosmik-network/semble/blob/14a76341ccdb939b91bef2be4ec277696c65fe19/src/modules/atproto/infrastructure/lexicons/card.json) · [BookHive library schema](https://github.com/nperez0111/bookhive/blob/a2178f456d926f23d3c5a32ae3908d2c7b66b742/lexicons/book.json)

## What the user authorizes

Reading a public hoard requires no login. Saving through an agent involves a browser consent step and two grants. The shipped implementation uses these clocks:

| Step | What is saved and for how long |
| --- | --- |
| Connect in the browser | A pending transaction and its browser cookie allow ten minutes to finish connecting. The returned authorization code is single-use and lasts two minutes. This cookie serves the consent flow. |
| Agent calls Tabhoard | The MCP client receives a 15-minute access token for Tabhoard's MCP resource and the `saves` scope. Each successful refresh consumes the old refresh token. The 45-day renewal deadline is measured from the original code exchange; rotation preserves that deadline. |
| Tabhoard writes to the user's PDS | A separate confidential atproto OAuth client uses `private_key_jwt` and DPoP. It requests `atproto` plus create access for the Semble card, collection and collection-link records and the BookHive book record. The PDS issuer controls renewal and can require consent again before the MCP deadline. |

The local demo keeps credentials in memory. The Cloudflare release configuration stores OAuth state and PDS sessions in a private SQLite-backed Durable Object so the container can recover them after a restart. The public origin is part of the OAuth identity: a connection authorized on a staging hostname must reconnect on the final hostname. Hosted acceptance should reuse the original client connection after a restart and perform a scoped write on the canonical host. [Tabhoard source](https://github.com/brittanyellich/tabhoard)
