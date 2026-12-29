// Loaded into every test server before its own code. The server ends with the test run, however that ends, and it
// reaches no outside service: the addresses of z.ai, OpenAI, Anthropic and Tavily and the usual one of SearXNG lead to stand-ins on this machine, all others nowhere.
import { rmSync } from 'node:fs'

const { CORPO_E2E_DIR: dir, CORPO_E2E_ZAI: zai, CORPO_E2E_OPENAI: openai, CORPO_E2E_ANTHROPIC: anthropic, CORPO_E2E_TAVILY: tavily, CORPO_E2E_SEARXNG: searxng } = process.env

// The other end of this pipe is the test process. When it is gone, also after a kill, the pipe closes.
process.stdin.on('close', () => {
  if (dir) rmSync(dir, { recursive: true, force: true })
  process.kill(process.pid, 'SIGKILL')
}).resume()

const real = globalThis.fetch
const places = [['https://api.z.ai/api/paas', zai], ['https://api.openai.com/v1', openai], ['https://api.anthropic.com', anthropic], ['https://api.tavily.com', tavily], ['http://127.0.0.1:18888', searxng]] as const
globalThis.fetch = (input, init) => {
  const url = String(input)
  for (const [outside, here] of places) if (here && url.startsWith(`${outside}/`)) return real(here + url.slice(outside.length), init)
  return Promise.reject(new TypeError(`A test tried to reach ${new URL(url).origin}`))
}
