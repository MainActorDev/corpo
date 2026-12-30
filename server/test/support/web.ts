// A signed-in browser for tests, over app.inject or a real port.
import { join } from 'node:path'
import type { FastifyInstance, InjectOptions } from 'fastify'
import { newAuthenticatorKey, openAccountVault, saveAccount } from '../../src/accounts/account.ts'
import { codeAt, timeStep } from '../../src/accounts/codes.ts'
import { buildApp, type AppOptions } from '../../src/app.ts'
import { readOrigin, type Config } from '../../src/config.ts'
import type { Store } from '../../src/db/store.ts'
import type { Keys } from '../../src/keys.ts'
import type { Vault } from '../../src/secrets.ts'
import { openEngine, type Engine, type EngineOptions } from '../../src/engine/engine.ts'
import type { Models } from '../../src/models/store.ts'
import { standIn } from './model.ts'
import { fixed } from './models.ts'
import { tempDir } from './setup.ts'

export const ORIGIN = 'http://127.0.0.1:4180'
export const PAGES = 'http://127.0.0.1:4181'
export const NAME = 'Olive Owner'
export const PASSWORD = 'planted-password-7391'

export function testConfig(dataDir: string, origin = ORIGIN, trustProxy = false): Config {
  return { host: '127.0.0.1', port: 0, ...readOrigin(origin), pages: { origin: PAGES, port: 0 }, trustProxy, dataDir, keyFile: join(dataDir, 'master.key'), searxng: { address: 'http://127.0.0.1:9', engines: ['google cse'] } }
}

export interface SiteOptions extends Partial<Omit<AppOptions, 'config' | 'engine' | 'vault'>> {
  dir?: string
  origin?: string
  trustProxy?: boolean
  now?: () => number
  account?: boolean
  engine?: Partial<EngineOptions>
  /** Where SearXNG is until the owner saves an address. */
  searxng?: string
  keysOf?(store: Store, vault: Vault): Keys
  modelsOf?(store: Store, vault: Vault): Models
}

/** The whole server on a folder of its own. close() stops it like a shutdown does. */
export async function openSite({ dir = tempDir(), origin = ORIGIN, trustProxy = false, now = Date.now, account = true, engine: engineOptions, searxng, keysOf, modelsOf, ...rest }: SiteOptions = {}) {
  const config = testConfig(dir, origin, trustProxy)
  if (searxng) config.searxng = { ...config.searxng, address: searxng }
  const engine: Engine = openEngine({ dataDir: dir, modelFor: () => fixed(standIn()), retryDelaysMs: [1, 1], now, ...engineOptions })
  const vault = openAccountVault(engine.store, config.keyFile)
  const app = await buildApp({ config, engine, vault, ...(keysOf ? { keys: keysOf(engine.store, vault) } : {}), ...(modelsOf ? { models: modelsOf(engine.store, vault) } : {}), ...rest })
  const key = newAuthenticatorKey()
  // Two steps back, so that the code of this moment is still unused.
  const backupCodes = account ? await saveAccount(engine.store, vault, { name: NAME, password: PASSWORD, key, usedStep: timeStep(now()) - 2 }) : []
  let closed = false
  return {
    dir, config, engine, vault, app, key, backupCodes,
    code: (shift = 0) => codeAt(key, timeStep(now()) + shift),
    async close() {
      if (closed) return
      closed = true
      await app.close()
      await engine.close()
    },
  }
}
export type Site = Awaited<ReturnType<typeof openSite>>

export const sameOrigin = (origin = ORIGIN) => ({ host: new URL(origin).host, origin, 'sec-fetch-site': 'same-origin' })

export function browser(app: FastifyInstance, origin = ORIGIN) {
  let cookie = ''
  const send = async (options: InjectOptions) => {
    const res = await app.inject({ ...options, headers: { ...sameOrigin(origin), ...(cookie ? { cookie } : {}), ...options.headers } })
    for (const c of res.cookies) cookie = c.value ? `${c.name}=${c.value}` : ''
    return res
  }
  return {
    get cookie() { return cookie },
    set cookie(value: string) { cookie = value },
    send,
    get: (url: string) => send({ method: 'GET', url }),
    post: (url: string, body: object = {}, headers: Record<string, string> = {}) => send({ method: 'POST', url, payload: body, headers }),
  }
}
export type Browser = ReturnType<typeof browser>

/** Uses a backup code, so that several sign-ins in one test do not wait for the next time step. */
export async function signedIn(site: Site, backup = 0, headers: Record<string, string> = {}): Promise<Browser> {
  const b = browser(site.app, site.config.origin)
  const res = await b.post('/api/sign-in', { password: PASSWORD, code: site.backupCodes[backup]! }, headers)
  if (res.statusCode !== 200) throw new Error(`Sign-in failed: ${res.body}`)
  return b
}
