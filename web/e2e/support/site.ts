// A real server on a folder of its own, that a test can stop and start again.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { codeAt, timeStep } from '../../../server/src/accounts/codes.ts'

const SERVER = fileURLToPath(new URL('../../../server/', import.meta.url))
const HERE = fileURLToPath(new URL('./', import.meta.url))
/** "demo" is the scripted demo. "odd" has the cases that the demo does not show. */
const PROGRAMS = { demo: 'demo/main.ts', odd: join(HERE, 'odd.ts') }
export type Program = keyof typeof PROGRAMS

export interface Account { name: string; password: string; key: string; backup: string[] }

export class Site {
  readonly dir = mkdtempSync(join(tmpdir(), 'corpo-e2e-'))
  readonly origin: string
  readonly account: Account | null
  output = ''
  #child: ChildProcess | null = null
  #lastStep = 0
  #backups = 0
  readonly #port: number
  readonly #program: Program
  readonly #pace: number

  constructor(port: number, { program = 'demo', pace = 0.15, account = true }: { program?: Program; pace?: number; account?: boolean } = {}) {
    this.#port = port
    this.#program = program
    this.#pace = pace
    this.origin = `http://127.0.0.1:${port}`
    this.account = account ? JSON.parse(execFileSync(process.execPath, [join(HERE, 'account.ts'), this.dir], { encoding: 'utf8' })) as Account : null
  }

  async start(): Promise<void> {
    const child = spawn(process.execPath, [PROGRAMS[this.#program]], {
      cwd: SERVER, stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, PORT: String(this.#port), CORPO_ORIGIN: this.origin, CORPO_DEMO_DIR: this.dir, CORPO_DEMO_PACE: String(this.#pace) },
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
