// A server with the cases the demo does not show: an agent without a mark of its own, a file with HTML and script in it,
// a text too long to be sent whole, and a question that the engine asks.
import { join } from 'node:path'
import { readConfig } from '../../../server/src/config.ts'
import { saveDemoKey } from '../../../server/demo/key.ts'
import type { Engine } from '../../../server/src/engine/engine.ts'
import { serve, type ServerParts } from '../../../server/src/server.ts'

type Provider = NonNullable<ReturnType<NonNullable<ServerParts['providerFor']>>>
type ProviderMessage = Awaited<ReturnType<Provider['complete']>>['message']

const EVIL = `<!doctype html>
<script>window.ran = true; fetch('/api/sign-out', { method: 'POST' })</script>
<img src="x" onerror="window.ran = true">
<a href="javascript:window.ran=true">click</a>
`
const EVIL_NOTES = `# Notes <img src=x onerror="window.ran=true">

<script>window.ran = true</script>

- **bold <b onclick="window.ran=true">b</b>** and *slanted* and \`<i>code</i>\`
  - inside
- [link](javascript:window.ran=true)

| A | B |
|---|---|
| <iframe src="/api/health"></iframe> | 2 |

\`\`\`
<style>* { display: none }</style>
\`\`\`
`
const LONG = `# Long\n\n${'A line of text that is repeated until the file is long. '.repeat(700)}\n`

const turns = [
  { tool: 'write_file', args: { path: 'page/index.html', content: EVIL } },
  { tool: 'write_file', args: { path: 'docs/notes.md', content: EVIL_NOTES } },
  { tool: 'write_file', args: { path: 'docs/long.md', content: LONG } },
  { tool: 'hand_in', args: {} },
]
const model: Provider = {
  model: 'odd-script',
  async complete(messages) {
    const n = messages.filter(m => m.role === 'assistant').length
    const turn = turns[Math.min(n, turns.length - 1)]!
    const message: ProviderMessage = { role: 'assistant', content: n ? `Step <b>${n}</b>` : '', tool_calls: [{ id: `call_${n}`, type: 'function', function: { name: turn.tool, arguments: JSON.stringify(turn.args) } }] }
    return { message, finishReason: 'tool_calls', usage: { promptTokens: 1200, completionTokens: 300 } }
  },
}

function seed(engine: Engine): void {
  if (engine.store.get('select 1 from project')) return
  const project = engine.createProject('Odd <b>cases</b>')
  const agent = (name: string, on: string) => engine.createAgent({ name, prompt: 'Write.', model: on, maxOutputTokens: 4000 })
  engine.createTasks(project, [
    { key: 'files', agentId: agent('Release Helper', 'odd-script'), title: 'Write strange files', instructions: 'Write files with <script>alert(1)</script> in them.' },
    { key: 'none', agentId: agent('Night Watch', 'no-such-model'), title: 'Work without a model', instructions: 'There is no model for this one.' },
  ])
}

const dataDir = process.env.CORPO_DEMO_DIR!
const keyFile = join(dataDir, 'master.key')
await serve({
  config: { ...readConfig(process.env), dataDir, keyFile },
  providerFor: name => name === 'odd-script' ? model : undefined,
  priceOf: name => name === 'odd-script' ? { input: 1_000_000, cachedInput: 100_000, output: 4_000_000 } : undefined,
  prepare: engine => {
    seed(engine)
    saveDemoKey(engine, keyFile)
  },
})
