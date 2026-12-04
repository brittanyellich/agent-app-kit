import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const defaultScript = fileURLToPath(new URL('./binding/bind.mjs', import.meta.url))

async function availablePort() {
  const reservation = createServer()
  await new Promise((resolve, reject) => {
    reservation.once('error', reject)
    reservation.listen(0, '127.0.0.1', resolve)
  })
  const { port } = reservation.address()
  await new Promise((resolve, reject) => {
    reservation.close((error) => error ? reject(error) : resolve())
  })
  return port
}

export function bindingLauncher(script = defaultScript) {
  let running
  let closed = false

  async function launch(session) {
    const port = await availablePort()
    if (closed) throw new Error('Setup is shutting down')
    const origin = 'http://127.0.0.1:' + port
    const child = spawn(process.execPath, [
      script, '--agent', session.agent, '--principal', session.principal, '--port', String(port),
    ], { cwd: dirname(script), env: { PATH: process.env.PATH, IDENT_LINK_RETURN_TO: session.returnTo ?? '' }, stdio: ['ignore', 'pipe', 'ignore'] })
    session.child = child
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        child.kill()
        reject(new Error('Binding helper startup timed out'))
      }, 20_000)
      const lines = createInterface({ input: child.stdout })
      lines.on('line', (line) => {
        if (line !== 'Operator binding setup: ' + origin) return
        clearTimeout(timer)
        lines.close()
        child.stdout.resume()
        resolve(origin)
      })
      child.once('close', () => {
        clearTimeout(timer)
        if (running === session) running = undefined
        reject(new Error('Binding helper exited'))
      })
      child.once('error', reject)
    })
  }

  return {
    open(agent, principal, returnTo) {
      if (closed) return Promise.reject(new Error('Setup is shutting down'))
      if (running) {
        if (running.agent === agent && running.principal === principal) return running.ready
        return Promise.reject(new Error('Another binding session is open'))
      }
      const session = { agent, principal, returnTo }
      running = session
      session.ready = launch(session).catch((error) => {
        if (!session.child && running === session) running = undefined
        throw error
      })
      return session.ready
    },
    close() {
      closed = true
      running?.child?.kill()
    },
  }
}
