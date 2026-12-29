import { fileURLToPath } from 'node:url'
import type { Provider } from '@mainactordev/steward'
import { getAccount, openAccountVault } from './accounts/account.ts'
import { buildApp } from './app.ts'
import { readConfig, type Config } from './config.ts'
import { AlreadyRunningError } from './db/open.ts'
import { openEngine, type Engine } from './engine/engine.ts'
import type { Price } from './engine/limits.ts'
import { openKeys, type Keys } from './keys.ts'
import { modelOf, priceOf as knownPrice, type Effort } from './models/catalog.ts'
import { zaiProvider } from './models/zai.ts'
import type { Plugin } from './plugins/plugin.ts'
import { webPlugin } from './plugins/web/plugin.ts'
import { searxngSearch } from './plugins/web/searxng.ts'
import { openSearchChoice, type SearchChoice } from './plugins/web/service.ts'
import { tavilySearch } from './plugins/web/tavily.ts'
import { Refusal } from './refusal.ts'

/** Longer than this, a request that hangs does not hold up a shutdown. */
const CLOSE_MS = 5000

export interface ServerParts {
  config?: Config
  /** Left out, the known models are called with the saved key. */
  providerFor?(model: string, effort: Effort): Provider | undefined
  priceOf?(model: string): Price | undefined
  /** Left out, the web search plugin with the real service. */
  plugins?: Plugin[]
  /** Runs once the database is open and before any work starts. */
  prepare?(engine: Engine): void
}

const codeOf = (e: unknown): string => String((e as { code?: unknown } | null)?.code ?? (e instanceof Error ? e.name : 'unknown'))

/** Undefined when the model is not known or its key is not saved. The key is read again for each call. `baseUrl` is for tests. */
export function savedModels(keys: () => Keys, baseUrl?: string) {
  return (id: string, effort: Effort): Provider | undefined => {
    const model = modelOf(id)
    const key = model && keys().use(model.key)
    return key ? zaiProvider({ model: model.id, baseUrl: baseUrl ?? model.baseUrl, key, effort }) : undefined
  }
}

async function start({ config = readConfig(process.env), prepare, ...parts }: ServerParts): Promise<void> {
  // The keys are in the database, which the engine opens. Nothing asks for one before the engine starts.
  let keys: Keys
  let search: SearchChoice
  const engine = openEngine({
    dataDir: config.dataDir,
    providerFor: parts.providerFor ?? savedModels(() => keys),
    priceOf: parts.priceOf ?? knownPrice,
    plugins: parts.plugins ?? [webPlugin({ searches: { searxng: searxngSearch({ address: () => search.address(), engines: config.searxng.engines }), tavily: tavilySearch(() => keys.use('tavily')) } })],
    onHalt: e => {
      console.error(`The database or the disk failed (${codeOf(e)}), so the server stops. Start it again to go on.`)
      process.exit(1)
    },
  })
  try {
    const vault = openAccountVault(engine.store, config.keyFile)
    keys = openKeys(engine.store, vault)
    search = openSearchChoice(engine.store, config.searxng)
    const app = await buildApp({ config, engine, vault, keys, search, webDir: fileURLToPath(new URL('../../web/dist', import.meta.url)), logger: true })
    prepare?.(engine)

    let stopping = false
    const stop = async () => {
      if (stopping) return
      stopping = true
      // The live streams end first, then open requests, then the work; an unfinished run goes back in the queue.
      await Promise.race([app.close(), new Promise(done => setTimeout(done, CLOSE_MS))])
      await engine.close()
      process.exit(0)
    }
    for (const signal of ['SIGINT', 'SIGTERM'] as const) {
      process.on(signal, () => {
        stop().catch(e => {
          console.error(`The server did not stop cleanly (${codeOf(e)}).`)
          process.exit(1)
        })
      })
    }

    engine.start()
    await app.listen({ host: config.host, port: config.port })
    console.log(`Open ${config.origin}`)
    if (!getAccount(engine.store)) console.log('There is no account yet. Stop the server and run: pnpm account:create')
  } catch (e) {
    await engine.close()
    throw e
  }
}

/** Starts the server, or says in plain words why it cannot start. */
export async function serve(parts: ServerParts): Promise<void> {
  try { await start(parts) } catch (e) {
    const code = codeOf(e)
    console.error(
      e instanceof Refusal || e instanceof AlreadyRunningError ? e.message
      : code === 'EADDRINUSE' ? 'The port is already in use. Stop the other program or set PORT.'
      : e instanceof Error ? `The server cannot start (${code}): ${e.message}` : 'The server cannot start.')
    process.exit(1)
  }
}
