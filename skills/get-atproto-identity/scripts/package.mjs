import { lstat, readFile, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const files = [
  'SKILL.md', 'assets/setup.css', 'assets/clipboard.js', 'assets/crate-social.svg', 'references/package-and-setup.md', 'references/qualification.md',
  'references/third-party.md', 'references/runtime-authorization.md', 'package.json', 'package-lock.json',
  'scripts/continue.mjs', 'scripts/package.mjs', 'scripts/setup.mjs', 'scripts/setup.test.mjs',
  'scripts/verifier.mjs', 'scripts/verifier.test.mjs',
  'scripts/binding/bind.mjs', 'scripts/binding/config.mjs', 'scripts/binding/network.mjs',
  'scripts/binding/page.mjs', 'scripts/binding/style.css', 'scripts/binding/fixtures.mjs',
  'scripts/binding/binding.test.mjs', 'scripts/binding/config.test.mjs',
  'scripts/binding/flow.test.mjs', 'scripts/binding/network.test.mjs', 'scripts/binding/page.test.mjs',
].sort()
const blocks = []
for (const file of files) {
  const source = new URL(file, root)
  if (!(await lstat(source)).isFile()) throw new Error('Expected a regular source file')
  const body = await readFile(source)
  const header = Buffer.alloc(512)
  const put = (offset, value) => header.write(value, offset, 'ascii')
  const octal = (offset, length, value) => put(offset, value.toString(8).padStart(length - 1, '0') + '\0')
  const name = 'get-atproto-identity/' + file
  if (name.length > 100) throw new Error('Archive path too long')
  put(0, name)
  octal(100, 8, 0o644)
  octal(108, 8, 0)
  octal(116, 8, 0)
  octal(124, 12, body.length)
  octal(136, 12, 0)
  header.fill(32, 148, 156)
  put(156, '0')
  put(257, 'ustar\0' + '00')
  put(148, header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0') + '\0 ')
  blocks.push(header, body, Buffer.alloc((512 - body.length % 512) % 512))
}
const output = process.argv[2]
if (!output) throw new Error(`Usage: node ${fileURLToPath(import.meta.url)} <archive.tar.gz>`)
await writeFile(output, gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)])), { flag: 'wx' })
