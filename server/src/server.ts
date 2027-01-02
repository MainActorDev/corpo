import { fileURLToPath } from 'node:url'
import { getAccount, openAccountVault } from './accounts/account.ts'
import { buildApp } from './app.ts'
import { readConfig, type Config } from './config.ts'
import { AlreadyRunningError } from './db/open.ts'
import { openEngine, type Engine } from './engine/engine.ts'
import { openKeys, type Keys } from './keys.ts'
import type { connect } from './models/connect.ts'
import type { PageCamera } from './camera.ts'
import { buildPages, pageLinks } from './pages/address.ts'
import { openModels, type Models } from './models/store.ts'
import { feedsPlugin } from './plugins/feeds/plugin.ts'
import type { Plugin } from './plugins/plugin.ts'
import { openDocker, type Docker } from './plugins/tools/docker.ts'
import { webPlugin } from './plugins/web/plugin.ts'
import { searxngSearch } from './plugins/web/searxng.ts'
import { openSearchChoice, type SearchChoice } from './plugins/web/service.ts'
import { tavilySearch } from './plugins/web/tavily.ts'
import { Refusal } from './refusal.ts'

/** Longer than this, a request that hangs does not hold up a shutdown. */
const CLOSE_MS = 5000

export interface ServerParts {
  config?: Config
  /** Left out, the owner's models are called where he said. */
  connect?: typeof connect
  /** Left out, web search with the real service, and news feeds. */
  plugins?: Plugin[]
  /** The folder with the plugins that can be installed. Left out, the one of Corpo. */
  catalogue?: string
  /** Left out, the page camera that uses a folder in the data folder. */
  camera?: PageCamera
  /** Left out, the Docker of this computer. The tools of installed plugins run in it. */
  docker?: Docker
  /** Runs once the database is open and before any work starts. */
  prepare?(engine: Engine, models: Models): void
}

const codeOf = (e: unknown): string => String((e as { code?: unknown } | null)?.code ?? (e instanceof Error ? e.name : 'unknown'))

async function start({ config = readConfig(process.env), prepare, ...parts }: ServerParts): Promise<void> {
  // The keys are in the database, which the engine opens. Nothing asks for one before the engine starts.
  let keys: Keys
  let models: Models
  let search: SearchChoice
  const engine = openEngine({
    dataDir: config.dataDir, ...(parts.camera ? { camera: parts.camera } : {}), docker: parts.docker ?? openDocker(),
    modelFor: (...asked) => models.forAgent(...asked),
    plugins: parts.plugins ?? [webPlugin({ searches: { searxng: searxngSearch({ address: () => search.address(), engines: config.searxng.engines }), tavily: tavilySearch(() => keys.use('tavily')) } }), feedsPlugin()],
    onHalt: e => {
      console.error(`The database or the disk failed (${codeOf(e)}), so the server stops. Start it again to go on.`)
      process.exit(1)
    },
  })
  try {
    const vault = openAccountVault(engine.store, config.keyFile)
    keys = openKeys(engine.store, vault)
    models = openModels(engine.store, vault, parts.connect ? { connect: parts.connect } : {})
    search = openSearchChoice(engine.store, config.searxng)
    const links = pageLinks(config.pages.origin)
    const pages = buildPages({ config, engine, links, logger: true })
    const app = await buildApp({ config, engine, vault, links, keys, models, search, ...(parts.catalogue === undefined ? {} : { catalogue: parts.catalogue }), webDir: fileURLToPath(new URL('../../web/dist', import.meta.url)), logger: true })
    prepare?.(engine, models)

    let stopping = false
    const stop = async () => {
      if (stopping) return
      stopping = true
      // The live streams end first, then open requests, then the work; an unfinished run goes back in the queue.
      await Promise.race([Promise.all([app.close(), pages.close()]), new Promise(done => setTimeout(done, CLOSE_MS))])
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
    await pages.listen({ host: config.host, port: config.pages.port }).catch(e => {
      throw codeOf(e) === 'EADDRINUSE' ? new Refusal(`The port ${config.pages.port}, where the pages of the Designer and of plugins are shown, is already in use. Stop the other program or set CORPO_PAGES_PORT.`) : e
    })
    console.log(`Open ${config.origin}`)
    if (config.cookie.secure && config.pages.origin.startsWith('http://')) console.log('The pages of the Designer and of plugins cannot be shown yet. Set CORPO_PAGES_ORIGIN to a second https address of this server.')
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
