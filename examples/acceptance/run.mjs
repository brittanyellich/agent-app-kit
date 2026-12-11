import { readFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import defaults from './manifest.mjs';
import { fixture, loopback } from './kit-client.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    kit: { type: 'string' },
    source: { type: 'string' },
    manifest: { type: 'string' },
  },
});
const manifest = values.manifest
  ? (await import(pathToFileURL(resolve(values.manifest)))).default
  : defaults;
const [mode, id] = positionals;
const selected = id ? manifest.filter((app) => app.id === id) : manifest;

function command(step, source) {
  return new Promise((done, fail) => {
    const child = spawn(step.command, step.args, {
      cwd: resolve(source, step.cwd ?? '.'),
      stdio: 'inherit',
    });
    child.once('error', fail);
    child.once('exit', (code, signal) => {
      if (code === 0) done();
      else fail(new Error(step.command + ' exited with ' + (signal ?? code)));
    });
  });
}

async function runWire(descriptor) {
  const config = JSON.parse(await readFile(descriptor, 'utf8'));
  loopback(config.pds);
  loopback(config.broker);
  for (const entry of selected) {
    try {
      await entry.wire(await fixture(config, entry.id));
      console.log('PASS wire ' + entry.id);
    } catch (error) {
      console.error('FAIL wire ' + entry.id, error);
      process.exitCode = 1;
    }
  }
}

async function runLocal() {
  const kit = fileURLToPath(
    new URL('../../local-test-kit/kit.mjs', import.meta.url),
  );
  const name = 'acceptance-' + randomUUID();
  const run = promisify(execFile);
  try {
    const { stdout } = await run(process.execPath, [kit, 'start', name]);
    await runWire(JSON.parse(stdout).descriptor);
  } finally {
    await run(process.execPath, [kit, 'reset', name]).catch((error) => {
      console.error('Could not reset ' + name, error.message);
      process.exitCode = 1;
    });
  }
}

if (mode === 'list' && !id) {
  for (const entry of manifest)
    console.log(entry.id + (entry.native ? ' (wire, native)' : ' (wire)'));
} else if (
  mode === 'local' &&
  !values.kit &&
  selected.length &&
  positionals.length <= 2
) {
  await runLocal();
} else if (
  mode === 'wire' &&
  values.kit &&
  selected.length &&
  positionals.length <= 2
) {
  await runWire(values.kit);
} else if (
  mode === 'native' &&
  id &&
  selected[0]?.native &&
  values.source &&
  positionals.length === 2
) {
  for (const step of selected[0].native) await command(step, values.source);
  console.log('PASS native ' + id);
} else {
  console.error(
    'Usage: node examples/acceptance/run.mjs list | local [app] | wire [app] --kit FILE | native APP --source CHECKOUT [--manifest MODULE]',
  );
  process.exitCode = 2;
}
