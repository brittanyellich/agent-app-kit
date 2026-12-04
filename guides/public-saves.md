# Follow an article and a book in Tabhoard

“Save this article and add *A Wizard of Earthsea* to my reading list.” Suppose the reader has chosen public saves in their own repo. Interest is enough to save an item. A review, rating, or recommendation would express something different.

| Action | Native representation | What the tool needs to resolve |
| --- | --- | --- |
| Save an article | A Semble `network.cosmik.card` with type `URL`, the article URL and tagged `network.cosmik.card#urlContent` containing that URL | Check whether this reader already saved the link. A movie or other web resource can use the same URL path. |
| Save a book | A BookHive `buzz.bookhive.book` with title, authors, catalog `hiveId`, creation time and status `buzz.bookhive.defs#wantToRead` | Resolve the catalog match first. Ask about ambiguous editions. If a matching library entry exists, retain its reading progress, status and review. |

Follow one save: the MCP server authorizes the reader, validates the item, and writes the native record to the reader’s PDS. Use the returned AT URI to read the record back. A public AppView can list the two collections for that DID, follow pagination, and project each row into a label, destination, and source record URI. Grouping by title would collapse distinct editions or unrelated articles. A cached view should update when the source record changes or disappears.

A page showing *all* native saves can discover them by collection. A page showing *only saves made here* needs a way to remember that selection, such as references to the native records. Ask the builder which page they intend before introducing another collection.

[Tabhoard](https://tabhoard.at/) uses the all-native-saves approach. Its signed-out page at `/u/{did}` reads the user's PDS on demand, including Semble URL cards and BookHive books currently marked Want to Read. An existing reviewed book retains its original record and can therefore stay off the page. The MCP tools are `save_url` and `save_book`. Each create uses the observed repo commit as a precondition and rescans after a conflict or uncertain response.

The app handoff reports disposable-PDS tests for pagination, existing saves, conflicts, and signed-out reads using the SDK reference CLI. Hosted OAuth consent, real catalog resolution, indexing in both native AppViews, and signed-out readback on the final host still need live acceptance. [Semble card schema](https://github.com/cosmik-network/semble/blob/14a76341ccdb939b91bef2be4ec277696c65fe19/src/modules/atproto/infrastructure/lexicons/card.json) · [BookHive library schema](https://github.com/nperez0111/bookhive/blob/a2178f456d926f23d3c5a32ae3908d2c7b66b742/lexicons/book.json)
