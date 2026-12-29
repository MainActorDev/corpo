import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ORIGIN, openSite, sameOrigin } from './support/web.ts'

let webDir: string
beforeAll(() => {
  webDir = mkdtempSync(join(tmpdir(), 'corpo-web-'))
  writeFileSync(join(webDir, 'index.html'), '<title>Corpo</title>')
})
afterAll(() => rmSync(webDir, { recursive: true, force: true }))

/** The app without its engine in the way: closing it closes both. */
async function buildApp(options: { webDir?: string } = {}) {
  const site = await openSite({ account: false, ...options })
  return { inject: (o: string | { method: 'POST'; url: string }) => site.app.inject({ headers: sameOrigin(ORIGIN), ...(typeof o === 'string' ? { url: o } : o) }), close: site.close }
}

describe('app', () => {
  it('reports health with the security headers', async () => {
    const app = await buildApp()
    const res = await app.inject('/api/health')
    expect(res.json()).toEqual({ ok: true })
    expect(res.headers['content-security-policy']).toContain("default-src 'self'")
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    await app.close()
  })

  it('serves the web app for its own addresses', async () => {
    const app = await buildApp({ webDir })
    for (const url of ['/', '/projects/landing?tab=files']) {
      const res = await app.inject(url)
      expect(res.statusCode).toBe(200)
      expect(res.body).toContain('Corpo')
    }
    await app.close()
  })

  it('answers 404 for unknown API calls, missing files and other methods', async () => {
    const app = await buildApp({ webDir })
    expect((await app.inject('/api/nope')).statusCode).toBe(404)
    expect((await app.inject('/assets/gone.js')).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: '/projects' })).statusCode).toBe(404)
    await app.close()
  })

  it('works without a built web app', async () => {
    const app = await buildApp({ webDir: join(webDir, 'missing') })
    expect((await app.inject('/')).statusCode).toBe(404)
    await app.close()
  })
})
