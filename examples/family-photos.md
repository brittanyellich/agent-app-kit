# Family photos · invitation-only distribution

This fictional exercise covers the case where both the app and its data are privately shared. An owner invites a relative into an album. The recipient signs in, accepts as the intended DID, and opens an original image using their album membership.

```mermaid
flowchart LR
  Owner -->|private invitation| Relative
  Relative -->|authenticated read| Album
  Album -->|membership check| Original[Original image]
```

**Try the design.** Give a nonmember the same landing link, thumbnail URL and original image URL. Check each independently, then remove the invited member and repeat. Decide what access removal can accomplish for media already downloaded to a device.

[Invitation-only distribution](../guides/discovery.md) · [Design data and access](../guides/access.md)
