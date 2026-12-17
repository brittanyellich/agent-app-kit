# Work with Lexicons

A Lexicon gives independently built apps a shared vocabulary. Start with the action's meaning: “want to read” already exists in BookHive. Inspect the record key, required fields, value constraints and referenced definitions. Then check how a consuming app identifies the subject and handles updates. Two valid records can still represent the same save twice. [Compare the article and book models](public-saves.md).

## Find a Lexicon that's already in use

Use [Lexicon Garden](https://lexicon.garden/) to find Lexicons that are already in use before you create one. Agents can connect to its MCP server at `https://lexicon.garden/mcp` (tools include `search_lexicons`, `resolve_lexicon` and `describe_lexicon`) or read [its llms.txt](https://lexicon.garden/llms.txt). The MCP server is read-only and needs no sign-in.

## Try a small record locally

Suppose an app needs a short observation. Save this illustrative schema as `lexicons/org/example/observation.json` and the record below it as `record.json`. The example namespace belongs to the tutorial. Choose an authority you control before publishing.

```json
{"lexicon":1,"id":"org.example.observation","defs":{"main":{"type":"record","key":"tid","record":{"type":"object","required":["text"],"properties":{"text":{"type":"string","minLength":1,"maxLength":300}}}}}}
```

```json
{"$type":"org.example.observation","text":"The first seedling appeared today."}
```

The [`@atproto/lex-builder`](https://www.npmjs.com/package/@atproto/lex-builder) CLI expects one file per NSID under `lexicons/`. In a scratch directory with Node.js 22.18 or newer and npm, generate the validators and run them:

```sh
npm init -y
npm pkg set type=module
npm pkg set overrides.minimatch=11.0.13
npm install @atproto/lex-schema@0.4.1
npm install --save-dev @atproto/lex-builder@0.1.25
npm audit
npx lex-builder build --lib @atproto/lex-schema --import-ext .ts --index-file
cat > validate.ts <<'TS'
import { readFileSync } from 'node:fs'
import { org } from './src/lexicons/index.ts'
const record = JSON.parse(readFileSync('record.json', 'utf8'))
org.example.observation.$validate(record)
console.log('Valid observation')
TS
node validate.ts
```

The override selects a patched version of the builder’s transitive glob matcher. Keep it scoped to this scratch project.

`lex-builder build` writes TypeScript schemas to `src/lexicons/`. Node runs the `.ts` files directly, and `--import-ext .ts` makes the generated imports match. In a bundled or compiled app, keep the default `.js` extension. `$validate` throws a validation error when the record doesn't match. Use `$safeValidate` when you want a result object instead.

Remove `text` from the record and rerun. Expect validation to fail. For schemas that reference other Lexicons, place their definitions under `lexicons/` too, then rerun the builder. To call XRPC methods or use Bluesky records from an app, use the `Client` from `@atproto/lex` with [`@bsky/sdk`](https://www.npmjs.com/package/@bsky/sdk) rather than `@atproto/api`.

## Publish under your own authority

1. Install [goat](https://github.com/bluesky-social/goat). In a clean project, run `goat lex new record org.example.observation`, substituting your actual NSID. Edit the generated schema under `lexicons/`, update the sample's `$type`, and rerun local validation with that schema.
2. Choose the account that publishes schemas for the namespace. For the illustrative ID above, DNS TXT at `_lexicon.example.org` would contain `did=<schema publisher DID>`. For a nested namespace, reverse the entire prefix before the final name. Check the TXT answer with `dig +short TXT _lexicon.example.org` using your own domain.
3. Review the schemas in the project and sign in as the schema publisher with `goat account login`. When ready to make them public, run `goat lex publish`. The schema record uses collection `com.atproto.lexicon.schema` and the full NSID as its record key. End-user observations belong in the observation collection in each writer's repo.
4. From a fresh directory, run `goat lex pull org.example.observation` with the real ID. Compare the resolved ID and definitions with your source and validate the sample against the downloaded schema with the builder above. Keep old records valid by making new fields optional. Use a new NSID for incompatible changes. See the [Lexicon style guide](https://atproto.com/guides/lexicon-style-guide).

[Official publishing walkthrough](https://atproto.com/guides/publishing-lexicons) · [Lexicon specification](https://atproto.com/specs/lexicon)
