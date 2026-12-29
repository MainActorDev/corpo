import { fileURLToPath } from 'node:url'
import type { Provider } from '@mainactordev/steward'
import { getAccount, openAccountVault } from './accounts/account.ts'
import { buildApp } from './app.ts'
import { readConfig, type Config } from './config.ts'
import { AlreadyRunningError } from './db/open.ts'
import { openEngine, type Engine } from './engine/engine.ts'
import type { Price } from './engine/limits.ts'
import { Refusal } from './refusal.ts'

/** Longer than this, a request that hangs does not hold up a shutdown. */
const CLOSE_MS = 5000

export interface ServerParts {
  config?: Config
  providerFor(model: string): Provider | undefined
  priceOf(model: string): Price | undefined
  /** Runs once the database is open and before any work starts. */
  prepare?(engine: Engine): void
}

const codeOf = (e: unknown): string => String((e as { code?: unknown } | null)?.code ?? (e instanceof Error ? e.name : 'unknown'))

async function start({ config = readConfig(process.env), providerFor, priceOf, prepare }: ServerParts): Promise<void> {
  const engine = openEngine({
    dataDir: config.dataDir, providerFor, priceOf,
    onHalt: e => {
      console.error(`The database or the disk failed (${codeOf(e)}), so the server stops. Start it again to go on.`)
      process.exit(1)
    },
  })
  try {
    const vault = openAccountVault(engine.store, config.keyFile)
    const app = await buildApp({ config, engine, vault, webDir: fileURLToPath(new URL('../../web/dist', import.meta.url)), logger: true })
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
