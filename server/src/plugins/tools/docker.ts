// Asks Docker, always without a shell and with a time limit. Nothing that Docker says itself is ever shown.
import { execFile, spawn } from 'node:child_process'
import { accessSync, constants, statSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { IMAGES, LABEL } from './box.ts'

export interface DockerState { isThere: boolean; runs: boolean; hasImage: boolean }
export interface Docker {
  /** The program itself, for the guard. Looked up each time, because the owner can install it while Corpo runs. */
  command(): string | undefined
  look(): Promise<DockerState>
  /** Removes every container with this value of the label. Returns false when Docker did not do it. */
  clean(owner: string): Promise<boolean>
  /** Removes one container. */
  drop(name: string): Promise<void>
  /** Downloads the image. `onPart` tells how many of its parts are there. */
  pull(onPart: (done: number, total: number) => void, signal: AbortSignal): Promise<boolean>
}

/** A busy computer needs some seconds for an answer. */
const ASK_MS = 20_000
const PULL_MS = 30 * 60_000
/** A program that was not started from a terminal often has a short list of places. */
const PLACES = ['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin']

/** The only variables of Corpo that Docker and the guard get. They say where Docker is, and hold no key of Corpo. */
export const dockerEnv = (): Record<string, string> =>
  Object.fromEntries(['PATH', 'HOME', 'DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH', 'XDG_RUNTIME_DIR'].flatMap(k => process.env[k] === undefined ? [] : [[k, process.env[k]]]))

function findDocker(): string | undefined {
  return [...(process.env.PATH ?? '').split(delimiter).filter(p => p.startsWith('/')), ...PLACES].map(p => join(p, 'docker')).find(p => {
    try { accessSync(p, constants.X_OK); return statSync(p).isFile() } catch { return false }
  })
}

export function openDocker(command: () => string | undefined = findDocker, askMs = ASK_MS): Docker {
  /** What it wrote, or nothing when it failed or took too long. */
  const ask = (args: string[]): Promise<string | undefined> => new Promise(resolve => {
    const docker = command()
    if (!docker) return resolve(undefined)
    execFile(docker, args, { timeout: askMs, killSignal: 'SIGKILL', env: dockerEnv(), maxBuffer: 1024 * 1024 }, (e, out) => resolve(e ? undefined : out))
  })
  return {
    command,
    async look() {
      if (!command()) return { isThere: false, runs: false, hasImage: false }
      if (await ask(['image', 'inspect', '--format', '{{.Id}}', IMAGES.node.ref]) !== undefined) return { isThere: true, runs: true, hasImage: true }
      return { isThere: true, runs: await ask(['version', '--format', '{{.Server.Version}}']) !== undefined, hasImage: false }
    },
    async clean(owner) {
      const out = await ask(['ps', '--all', '--quiet', '--no-trunc', '--filter', `label=${LABEL}=${owner}`])
      if (out === undefined) return false
      const ids = out.split('\n').filter(id => /^[0-9a-f]{12,64}$/.test(id))
      return ids.length === 0 || await ask(['rm', '--force', ...ids]) !== undefined
    },
    async drop(name) { await ask(['rm', '--force', name]) },
    pull: (onPart, signal) => new Promise(resolve => {
      const docker = command()
      if (!docker) return resolve(false)
      const child = spawn(docker, ['pull', IMAGES.node.ref], { env: dockerEnv(), stdio: ['ignore', 'pipe', 'ignore'], signal, timeout: PULL_MS, killSignal: 'SIGKILL' })
      const parts = new Map<string, boolean>()
      let rest = ''
      child.stdout.setEncoding('utf8').on('data', (text: string) => {
        const lines = (rest + text).split('\n')
        rest = lines.pop()!.slice(-1000)
        for (const line of lines) {
          const [, id, word] = /^([0-9a-f]{12}): (.+?)\s*$/.exec(line) ?? []
          if (id) parts.set(id, parts.get(id) === true || word === 'Pull complete' || word === 'Already exists')
        }
        if (parts.size) onPart([...parts.values()].filter(Boolean).length, parts.size)
      })
      child.on('error', () => resolve(false))
      child.on('close', code => resolve(code === 0))
    }),
  }
}
