// Loaded into every test server before its own code. The server ends with the test run, however that ends, and it
// reaches no outside service: the addresses of z.ai, OpenAI, Anthropic and Tavily and the usual one of SearXNG lead to stand-ins on this machine, all others nowhere.
// It finds no Docker except the stand-in of its test, and can start no other one.
import child from 'node:child_process'
import fs, { rmSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { basename } from 'node:path'

const { CORPO_E2E_DIR: dir, CORPO_E2E_ZAI: zai, CORPO_E2E_OPENAI: openai, CORPO_E2E_ANTHROPIC: anthropic, CORPO_E2E_TAVILY: tavily, CORPO_E2E_SEARXNG: searxng, CORPO_E2E_DOCKER: docker } = process.env

// The other end of this pipe is the test process. When it is gone, also after a kill, the pipe closes.
process.stdin.on('close', () => {
  if (dir) rmSync(dir, { recursive: true, force: true })
  process.kill(process.pid, 'SIGKILL')
}).resume()

const isOtherDocker = (path: unknown): boolean => basename(String(path)).startsWith('docker') && path !== docker
const { accessSync } = fs
fs.accessSync = (path, mode) => {
  if (isOtherDocker(path)) throw Object.assign(new Error('A test does not see this program.'), { code: 'ENOENT' })
  accessSync(path, mode)
}
for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync'] as const) {
  const start = child[name] as (...args: unknown[]) => unknown
  Object.assign(child, { [name]: (...args: unknown[]) => {
    if (isOtherDocker(args[0])) throw new Error('A test tried to start the real Docker.')
    return start(...args)
  } })
}
syncBuiltinESMExports()

const real = globalThis.fetch
const places = [['https://api.z.ai/api/paas', zai], ['https://api.openai.com/v1', openai], ['https://api.anthropic.com', anthropic], ['https://api.tavily.com', tavily], ['http://127.0.0.1:18888', searxng]] as const
globalThis.fetch = (input, init) => {
  const url = String(input)
  for (const [outside, here] of places) if (here && url.startsWith(`${outside}/`)) return real(here + url.slice(outside.length), init)
  return Promise.reject(new TypeError(`A test tried to reach ${new URL(url).origin}`))
}
