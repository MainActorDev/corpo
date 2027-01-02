import { spawn, type ChildProcess } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** `docker` is empty for the real one. */
export const spawnWorker = (dir: string, docker: string, zai: string): ChildProcess =>
  spawn(process.execPath, [fileURLToPath(new URL('./tool-worker.ts', import.meta.url)), dir, docker, zai], { stdio: ['ignore', 'ignore', 'inherit'] })
