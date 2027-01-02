// A real server on a folder of its own, that a test can stop and start again.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { codeAt, timeStep } from '../../../server/src/accounts/codes.ts'
import { standIn } from './docker.ts'

const SERVER = fileURLToPath(new URL('../../../server/', import.meta.url))
const HERE = fileURLToPath(new URL('./', import.meta.url))
/** "shelf" is "real" with plugins that the test puts on its shelf. "demo" is the scripted demo. "odd" has the cases that the demo does not show. "real" is the program the owner starts, with stand-ins for z.ai, OpenAI, Anthropic, Tavily and SearXNG. */
const PROGRAMS = { demo: 'demo/main.ts', odd: join(HERE, 'odd.ts'), real: 'src/main.ts', shelf: join(HERE, 'shelf.ts') }
export type Program = keyof typeof PROGRAMS

export interface Account { name: string; password: string; key: string; backup: string[] }
/** Where the stand-ins listen, for the program "real". */
export interface Services { zai: string; openai: string; anthropic: string; tavily: string; searxng: string }

export class Site {
  readonly dir = mkdtempSync(join(tmpdir(), 'corpo-e2e-'))
  readonly origin: string
  readonly account: Account | null
  /** The only Docker that this server can find. It is missing until a test lets it arrive. */
  readonly docker = standIn()
  output = ''
  #child: ChildProcess | null = null
  #lastStep = 0
  #backups = 0
  readonly #port: number
  readonly #program: Program
  readonly #pace: number
  readonly #services: Services | undefined

  constructor(port: number, { program = 'demo', pace = 0.15, hold, account = true, services }: { program?: Program; pace?: number; hold?: number | undefined; account?: boolean; services?: Services | undefined } = {}) {
    this.#port = port
    this.#program = program
    this.#pace = pace
    if (hold !== undefined) this.hold(hold)
    this.#services = services
    this.origin = `http://127.0.0.1:${port}`
    this.account = account ? JSON.parse(execFileSync(process.execPath, [join(HERE, 'account.ts'), this.dir], { encoding: 'utf8' })) as Account : null
  }

  /** Where the pages of the Designer are. Far from the ports of the other test servers, so that none is taken twice. */
  get pagesPort(): number { return this.#port - 10_000 }
  get #holdFile(): string { return join(this.dir, 'hold') }
  get #failFile(): string { return join(this.dir, 'fail') }
  /** No agent of the demo goes past so many steps. */
  hold(steps: number): void { writeFileSync(this.#holdFile, String(steps)) }
  /** From now on the first model of the demo fails with this reason, until it is called without one. A call that has started still works. */
  fail(reason = ''): void { writeFileSync(this.#failFile, reason) }
  /** Lets the agents of the demo go on after the option `hold`. */
  go(): void { rmSync(this.#holdFile) }
  get pagesOrigin(): string { return `http://127.0.0.1:${this.pagesPort}` }
  get pid(): number | undefined { return this.#child?.pid }

  async start(): Promise<void> {
    const child = spawn(process.execPath, ['--import', join(HERE, 'leash.ts'), PROGRAMS[this.#program]], {
      cwd: SERVER, stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        // The second address leads nowhere, in case something ever finds the real program after all.
        CORPO_E2E_DOCKER: this.docker.command, DOCKER_HOST: `unix://${this.docker.dir}/no-such.sock`, PATH: `${this.docker.dir}:${process.env.PATH}`, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, PORT: String(this.#port), CORPO_ORIGIN: this.origin, CORPO_PAGES_PORT: String(this.pagesPort), CORPO_DEMO_PACE: String(this.#pace), CORPO_DEMO_HOLD: this.#holdFile, CORPO_DEMO_FAIL: this.#failFile,
        CORPO_DEMO_DIR: this.dir, CORPO_DATA_DIR: this.dir, CORPO_E2E_DIR: this.dir, CORPO_E2E_ZAI: this.#services?.zai, CORPO_E2E_OPENAI: this.#services?.openai, CORPO_E2E_ANTHROPIC: this.#services?.anthropic, CORPO_E2E_TAVILY: this.#services?.tavily, CORPO_E2E_SEARXNG: this.#services?.searxng,
      },
    })
    this.#child = child
    await new Promise<void>((resolve, reject) => {
      let said = ''
      for (const out of [child.stdout, child.stderr]) {
        out.on('data', d => {
          said += d
          this.output += d
          if (said.includes(`Open ${this.origin}`)) resolve()
        })
      }
      child.once('exit', () => reject(new Error(`The server did not start: ${said}`)))
    })
  }

  /** SIGKILL is a crash, SIGTERM a normal stop. */
  async stop(signal: 'SIGTERM' | 'SIGKILL' = 'SIGTERM'): Promise<void> {
    const child = this.#child
    this.#child = null
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    const ended = new Promise(resolve => child.once('exit', resolve))
    child.kill(signal)
    await ended
  }

  async remove(): Promise<void> {
    await this.stop('SIGKILL')
    rmSync(this.dir, { recursive: true, force: true })
  }

  /** A code of the authenticator that was not used yet, or a backup code when this moment has none left. */
  code(): string {
    const { key, backup } = this.account!
    const step = timeStep(Date.now())
    if (step <= this.#lastStep) return backup[this.#backups++]!
    this.#lastStep = step
    return codeAt(Buffer.from(key, 'hex'), step)
  }
  backupCode(): string { return this.account!.backup[this.#backups++]! }
}
