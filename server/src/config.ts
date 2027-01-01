import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ENGINES, SEARXNG, searxngAddress } from './plugins/web/searxng.ts'
import type { SearxngStart } from './plugins/web/service.ts'
import { Refusal } from './refusal.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

export interface Config {
  host: string
  port: number
  /** The address the owner types, for example https://corpo.example. Requests for any other address are refused. */
  origin: string
  cookie: { name: string; secure: boolean }
  /** The second address. It shows only the pages of the Designer and of plugins, so that such a page is never a part of the app. */
  pages: { origin: string; port: number }
  /** Believe the client address that the proxy in front of this server reports. */
  trustProxy: boolean
  dataDir: string
  keyFile: string
  searxng: SearxngStart
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** Safari drops Secure cookies on http, also on this machine. So the plain name is for a loopback address only. */
export function readOrigin(origin: string, name = 'CORPO_ORIGIN'): Pick<Config, 'origin' | 'cookie'> {
  let url: URL
  try { url = new URL(origin) } catch { throw new Refusal(`${name} must be a web address such as https://corpo.example`) }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Refusal(`${name} must hold only the address, without a path: https://corpo.example`)
  if (url.protocol === 'https:') return { origin: url.origin, cookie: { name: '__Host-corpo', secure: true } }
  if (url.protocol === 'http:' && LOOPBACK.has(url.hostname)) return { origin: url.origin, cookie: { name: 'corpo', secure: false } }
  throw new Refusal(`${name} must start with https://. Plain http is allowed only for this machine itself, such as http://127.0.0.1:4180`)
}

/** `port` is where the app listens. The pages are one higher until something else is set. */
export function readPages(env: NodeJS.ProcessEnv, appOrigin: string, port: number): Config['pages'] {
  const own = Number(env.CORPO_PAGES_PORT || port + 1)
  if (!Number.isInteger(own) || own < 1 || own > 65535 || own === port) throw new Refusal('CORPO_PAGES_PORT must be a number from 1 to 65535, and not the port of the app')
  const { origin } = readOrigin(env.CORPO_PAGES_ORIGIN || `http://127.0.0.1:${own}`, 'CORPO_PAGES_ORIGIN')
  if (origin === appOrigin) throw new Refusal('CORPO_PAGES_ORIGIN must be another address than CORPO_ORIGIN, so that a page has no part in the app')
  return { origin, port: own }
}

/** Relative folders count from the repository, so a command works the same from anywhere. */
export function dataPaths(env: NodeJS.ProcessEnv): Pick<Config, 'dataDir' | 'keyFile'> {
  const dataDir = resolve(ROOT, env.CORPO_DATA_DIR || 'data')
  return { dataDir, keyFile: env.CORPO_KEY_FILE ? resolve(ROOT, env.CORPO_KEY_FILE) : join(dataDir, 'master.key') }
}

/** Where the owner's SearXNG is until he saves an address himself, and the search engines that it is asked to use. */
export function readSearxng(env: NodeJS.ProcessEnv): SearxngStart {
  const checked = searxngAddress(env.CORPO_SEARXNG_URL || SEARXNG)
  if ('refused' in checked) throw new Refusal(`CORPO_SEARXNG_URL cannot be used. ${checked.refused}`)
  const engines = (env.CORPO_SEARXNG_ENGINES ?? '').split(',').map(e => e.trim()).filter(Boolean)
  return { address: checked.address, engines: engines.length ? engines : ENGINES }
}

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const port = Number(env.PORT || 4180)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Refusal('PORT must be a number from 1 to 65535')
  const app = readOrigin(env.CORPO_ORIGIN || `http://127.0.0.1:${port}`)
  return {
    host: env.HOST || '127.0.0.1', port,
    ...app, pages: readPages(env, app.origin, port),
    trustProxy: env.CORPO_TRUST_PROXY === '1',
    ...dataPaths(env),
    searxng: readSearxng(env),
  }
}
