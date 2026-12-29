// A test run that is stopped in the middle leaves no server behind, and a leftover one does not disturb the next run.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { freePort } from './support/ports.ts'

const SITE = new URL('./support/site.ts', import.meta.url).href
const isAlive = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }

for (const signal of ['SIGKILL', 'SIGINT'] as const) {
  test(`a run that ends with ${signal} takes its server along`, async ({}, info) => {
    const port = await freePort(info.parallelIndex)
    const run = spawn(process.execPath, ['--input-type=module', '-e', `
      const { Site } = await import(${JSON.stringify(SITE)})
      const site = new Site(${port}, { account: false })
      await site.start()
      console.log(JSON.stringify({ pid: site.pid, dir: site.dir }))
      setInterval(() => {}, 1000)`], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: ['ignore', 'pipe', 'inherit'] })
    const said = await new Promise<string>(done => run.stdout.once('data', d => done(String(d))))
    const { pid, dir } = JSON.parse(said) as { pid: number; dir: string }
    expect([isAlive(pid), existsSync(dir)]).toEqual([true, true])
    expect((await fetch(`http://127.0.0.1:${port}/api/health`)).ok).toBe(true)
    run.kill(signal)
    await expect.poll(() => isAlive(pid)).toBe(false)
    await expect.poll(() => existsSync(dir)).toBe(false)
  })
}

test('a port that somebody has is left alone', async ({}, info) => {
  const ports = new Set<number>()
  const servers = []
  for (let i = 0; i < 5; i++) {
    const port = await freePort(info.parallelIndex)
    expect(ports.has(port)).toBe(false)
    ports.add(port)
    const s = createServer()
    await new Promise<void>(done => s.listen(port, '127.0.0.1', done))
    servers.push(s)
  }
  for (const s of servers) s.close()
})
