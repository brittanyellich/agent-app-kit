# Work with Lexicons

A Lexicon gives independently built apps a shared vocabulary. Start with the action's meaning: “want to read” already exists in BookHive. Inspect the record key, required fields, value constraints and referenced definitions. Then check how a consuming app identifies the subject and handles updates. Two valid records can still represent the same save twice. [Compare the article and book models](public-saves.md).

## Try a small record locally

Suppose an app needs a short observation. Save this illustrative schema as `observation.json` and the record below it as `record.json`. The example namespace belongs to the tutorial. Choose an authority you control before publishing.

```json
{"lexicon":1,"id":"org.example.observation","defs":{"main":{"type":"record","key":"tid","record":{"type":"object","required":["text"],"properties":{"text":{"type":"string","minLength":1,"maxLength":300}}}}}}
```

```json
{"$type":"org.example.observation","text":"The first seedling appeared today."}
```

In a scratch directory with Node.js and npm, install the validator and run the following from beside the two files:

```sh
npm install @atproto/lexicon@0.7.23
node --input-type=module <<'JS'
import { readFileSync } from 'node:fs'
import { Lexicons } from '@atproto/lexicon'
const read = name => JSON.parse(readFileSync(name, 'utf8'))
const schema = read('observation.json')
const lex = new Lexicons([schema])
const record = read('record.json')
lex.assertValidRecord(schema.id, record)
console.log('Valid observation')
JS
```

Remove `text` from the record and rerun. Expect validation to fail. For schemas with external references, load those Lexicons into the validator too.

## Publish under your own authority

1. Install [goat](https://github.com/bluesky-social/goat). In a clean project, run `goat lex new record org.example.observation`, substituting your actual NSID. Edit the generated schema under `lexicons/`, update the sample's `$type`, and rerun local validation with that schema.
2. Choose the account that publishes schemas for the namespace. For the illustrative ID above, DNS TXT at `_lexicon.example.org` would contain `did=<schema publisher DID>`. For a nested namespace, reverse the entire prefix before the final name. Check the TXT answer with `dig +short TXT _lexicon.example.org` using your own domain.
3. Review the schemas in the project and sign in as the schema publisher with `goat account login`. When ready to make them public, run `goat lex publish`. The schema record uses collection `com.atproto.lexicon.schema` and the full NSID as its record key. End-user observations belong in the observation collection in each writer's repo.
4. From a fresh directory, run `goat lex pull org.example.observation` with the real ID. Compare the resolved ID and definitions with your source and validate the sample against the downloaded schema. When evolving a published schema, check existing records and readers before publishing an update.

[Official publishing walkthrough](https://atproto.com/guides/publishing-lexicons) · [Lexicon specification](https://atproto.com/specs/lexicon)
