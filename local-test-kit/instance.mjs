import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFileSync, rmSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { installMcp } from './mcp.mjs';
import { installGroupHost } from './group-host.mjs';
import { createGroups } from './groups.mjs';
import { HttpError, loopback } from './protocol.mjs';

const [directory, name, generation, binary] = process.argv.slice(2);
const startupPath = join(directory, 'starting.json');
const startup = JSON.parse(readFileSync(startupPath, 'utf8'));
if (startup.generation !== generation) throw new Error('Instance ownership changed during startup');
const { control: token } = startup;
let listening;
const renewalInterval = process.env.CRATE_FIXTURE_RENEW_SECS;
const child = spawn(binary, ['local_at_fixture::serve', '--exact', '--nocapture'], {
  env: { PATH: process.env.PATH, AAK_LOCAL_CONTROL: token, RUST_BACKTRACE: '1',
    ...(renewalInterval !== undefined && { CRATE_FIXTURE_RENEW_SECS: renewalInterval }) },
  stdio: ['pipe', 'pipe', 'inherit'],
});

let closing = false;
function finish(code) {
  if (closing) return;
  closing = true;
  listening?.closeAllConnections();
  listening?.close();
  child.stdin.end();
  const deadline = setTimeout(() => child.kill('SIGKILL'), 2000);
  deadline.unref();
  const cleanup = () => {
    try {
      if (JSON.parse(readFileSync(startupPath, 'utf8')).generation === generation) {
        rmSync(directory, { recursive: true, force: true });
      }
    } finally {
      process.exit(code);
    }
  };
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) cleanup();
  else child.once('exit', cleanup);
}

child.stdin.on('error', () => {});
child.on('error', error => { console.error(error.message); finish(1); });
child.on('exit', () => finish(1));
process.on('SIGTERM', () => finish(0));
process.on('SIGINT', () => finish(0));

try {
  const input = createInterface({ input: child.stdout });
  let ready;
  for await (const line of input) {
    if (line.startsWith('AAK_READY ')) {
      ready = JSON.parse(line.slice('AAK_READY '.length));
      break;
    }
  }
  child.stdout.resume();
  if (!ready) throw new Error('vlPDS harness exited before reporting readiness');
  const app = createMcpExpressApp();
  listening = createServer(app);
  listening.requestTimeout = 60_000;
  listening.listen(0, loopback);
  await once(listening, 'listening');
  const origin = `http://${loopback}:${listening.address().port}`;
  const instance = { ...ready, mcp: `${origin}/mcp`, groupHost: origin, control: token, generation, name };
  const control = (req, res, next) => {
    if (req.headers.authorization !== `Bearer ${token}`) return res.sendStatus(401);
    next();
  };
  app.get('/control/status', control, (_req, res) => res.json({ generation }));
  app.post('/control/stop', control, (_req, res) => {
    res.once('finish', () => finish(0));
    res.sendStatus(204);
  });
  const groups = createGroups(instance);
  app.post('/groups', control, async (req, res) => {
    try {
      res.json(await groups.dispatch(req.body));
    } catch (error) {
      if (error instanceof HttpError) res.status(error.status).json(error.body);
      else throw error;
    }
  });
  installGroupHost(app, instance, groups);
  installMcp(app, instance, control);
  writeFileSync(join(directory, 'instance.tmp'), JSON.stringify(instance), { mode: 0o600 });
  renameSync(join(directory, 'instance.tmp'), join(directory, 'instance.json'));
} catch (error) {
  console.error(error.message);
  finish(1);
}
