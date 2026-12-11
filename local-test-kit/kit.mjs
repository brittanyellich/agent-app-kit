#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { broker, idPattern, request } from './protocol.mjs';

const uid = process.getuid();
const state = resolve(process.env.AAK_STATE_DIR ?? join(tmpdir(), `agent-app-kit-${uid}`));
const cache = resolve(process.env.AAK_BUILD_DIR ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'agent-app-kit/local-at'));
const [command, name, argument, ...extra] = process.argv.slice(2);
const commands = ['start', 'status', 'reset', 'lease'];
const print = value => console.log(JSON.stringify(value));
const read = path => JSON.parse(readFileSync(path, 'utf8'));

function readOptional(path) {
  try { return read(path); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}

function writeJson(path, value) {
  const temporary = `${path}.${randomUUID()}`;
  writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 });
  renameSync(temporary, path);
}

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
}

async function main() {
  if (!commands.includes(command) || !idPattern.test(name ?? '') || extra.length
    || (command === 'lease' ? !idPattern.test(argument ?? '') : argument !== undefined)) {
    throw new Error('Usage: node kit.mjs start|status|reset INSTANCE, or lease INSTANCE ID');
  }

  mkdirSync(state, { recursive: true, mode: 0o700 });
  const root = lstatSync(state);
  if (!root.isDirectory() || root.uid !== uid || (root.mode & 0o077)) {
    throw new Error('AAK_STATE_DIR must be a private directory owned by the current user');
  }
  const directory = join(state, name);
  const descriptor = join(directory, 'instance.json');
  const starting = join(directory, 'starting.json');
  const pidFile = join(directory, 'pid');
  const summary = ({ control: _control, ...instance }) => ({ ...instance, descriptor, running: true });

  async function waitForInstance(expectedGeneration) {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (!existsSync(directory)) throw new Error('Instance startup failed or instance stopped');
      const instance = readOptional(descriptor);
      if (instance) {
        if (expectedGeneration && instance.generation !== expectedGeneration) throw new Error('Instance generation changed');
        const status = await request(new URL(instance.mcp).origin, '/control/status', { token: instance.control });
        if (status.generation !== instance.generation) throw new Error('Instance generation changed');
        await request(instance.pds, '/xrpc/_health');
        return instance;
      }
      const pid = readOptional(pidFile);
      if (pid !== undefined && !alive(pid)) throw new Error('Instance exited during startup');
      await delay(100);
    }
    throw new Error('Instance startup timed out');
  }

  if (command === 'start') {
    const renewalInterval = process.env.CRATE_FIXTURE_RENEW_SECS;
    if (renewalInterval !== undefined && (!/^\d+$/.test(renewalInterval)
      || Number(renewalInterval) < 1 || Number(renewalInterval) > 600)) {
      throw new Error('CRATE_FIXTURE_RENEW_SECS must be an integer from 1 to 600');
    }
    const binary = join(cache, 'vlpds-harness');
    if (!existsSync(binary)) throw new Error('Build the vlPDS harness with local-test-kit/build.sh first');
    let acquired = false;
    try { mkdirSync(directory, { mode: 0o700 }); acquired = true; }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (acquired) {
      const generation = randomUUID();
      const control = randomBytes(32).toString('base64url');
      writeJson(starting, { generation, control });
      mkdirSync(join(directory, generation), { mode: 0o700 });
      const log = openSync(join(directory, 'service.log'), 'a', 0o600);
      const child = spawn(process.execPath, [
        fileURLToPath(new URL('./instance.mjs', import.meta.url)), directory, name, generation, binary,
      ], { detached: true, stdio: ['ignore', log, log] });
      closeSync(log);
      child.on('error', error => {
        console.error(error.message);
        if (!child.pid && readOptional(starting)?.generation === generation) {
          rmSync(directory, { recursive: true, force: true });
        }
      });
      if (child.pid) writeJson(pidFile, child.pid);
      child.unref();
    }
    return print(summary(await waitForInstance()));
  }

  if (!existsSync(directory)) {
    if (command === 'lease') throw new Error('Start the instance before requesting accounts');
    return print({ name, running: false });
  }

  if (command === 'reset') {
    const waitForStop = async (generation, attempts) => {
      for (let attempt = 0; attempt < attempts; attempt++) {
        if (readOptional(starting)?.generation !== generation) return true;
        await delay(100);
      }
      return false;
    };
    const startup = readOptional(starting);
    if (!startup && !existsSync(directory)) return print({ name, running: false });
    const pid = readOptional(pidFile);
    if (startup && pid !== undefined && !alive(pid)) {
      // Serialize stale cleanup per generation, then recheck it before renaming.
      // A competing start may claim the original name as soon as it is vacated.
      const lock = join(state, `.reset-${startup.generation}`);
      try { mkdirSync(lock, { mode: 0o700 }); }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (await waitForStop(startup.generation, 100)) return print({ name, running: false });
        throw new Error('Another reset did not finish');
      }
      try {
        if (readOptional(starting)?.generation === startup.generation) {
          const stale = `${directory}.stale-${startup.generation}`;
          renameSync(directory, stale);
          rmSync(stale, { recursive: true, force: true });
        }
      } finally {
        rmSync(lock, { recursive: true, force: true });
      }
      return print({ name, running: false });
    }
    let instance;
    try {
      instance = await waitForInstance(startup?.generation);
      await request(new URL(instance.mcp).origin, '/control/stop', { token: instance.control, method: 'POST' });
    } catch (error) {
      // The other reset may already have closed HTTP and still be reaping its PDS child.
      if (startup && await waitForStop(startup.generation, 30)) {
        return print({ name, running: false, generation: startup.generation });
      }
      throw error;
    }
    if (!await waitForStop(instance.generation, 100)) throw new Error('Instance did not stop');
    return print({ name, running: false, generation: instance.generation });
  }

  const instance = await waitForInstance();
  if (command === 'lease') {
    const lease = await broker(instance, '/lease', { id: argument });
    const path = join(directory, instance.generation, `lease-${argument}.json`);
    writeJson(path, lease);
    const { id, ...actors } = lease;
    return print({ id, credentials: path, actors: Object.fromEntries(
      Object.entries(actors).map(([role, { did, handle }]) => [role, { did, handle }]),
    ) });
  }
  return print(summary(instance));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
