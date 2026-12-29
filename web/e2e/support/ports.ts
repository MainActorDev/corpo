import { createServer } from 'node:net'

// Below the range that systems hand out by themselves. Each worker has a part of its own, and each run starts somewhere else,
// so a port stays free while a test restarts its server.
const PER_WORKER = 50
/** Set once for a run, before the workers start. See playwright.config.ts. */
export const pickBase = (): string => String(20_000 + Math.floor(Math.random() * 100) * 100)

const isFree = (port: number): Promise<boolean> => new Promise(done => {
  const s = createServer().once('error', () => done(false)).once('listening', () => s.close(() => done(true)))
  s.listen(port, '127.0.0.1')
})

let next = 0
export async function freePort(worker: number): Promise<number> {
  const first = Number(process.env.CORPO_E2E_PORTS || pickBase()) + worker * PER_WORKER
  for (let i = 0; i < PER_WORKER; i++) {
    const port = first + next++ % PER_WORKER
    if (await isFree(port)) return port
  }
  throw new Error('There is no free port for a test server.')
}
