# Runtime dependencies

The Skill uses the public AT Protocol OAuth implementation published by
Bluesky. Direct dependencies are locked to @atproto/oauth-client-node 0.5.12
and @atproto/oauth-types 0.7.7. Both are MIT-licensed. The dependency
tarballs and their license files are obtained from the npm registry with
`npm ci --ignore-scripts --no-audit --no-fund`. The bundle contains the
lockfile and original setup code. Each installed dependency retains its
own license notice. See https://github.com/bluesky-social/atproto.
