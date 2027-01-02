// A whole MCP server without any package. It reads one JSON message from each line of stdin and writes its answers to stdout.
// Nothing else may go to stdout. What you write with console.error is for you: Corpo shows its end when something goes wrong.
import { createInterface } from 'node:readline'

const tools = {
  count_words: {
    description: 'Counts the words and sentences of a text, and says how long it takes to read.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The text to count' },
        perMinute: { type: 'integer', minimum: 50, maximum: 1000, description: 'Words that a reader reads in a minute. Without it, 200' },
      },
      required: ['text'],
    },
    run({ text, perMinute = 200 }) {
      // An error becomes an answer that says what is wrong, so the agent can try again.
      if (typeof text !== 'string') throw new Error('Give the field "text" a text.')
      const words = text.split(/\s+/).filter(Boolean).length
      const sentences = text.split(/[.!?]+(?:\s|$)/).filter(s => s.trim()).length
      return `${words} words, ${sentences} sentences, about ${Math.max(1, Math.round(words / perMinute))} min to read`
    },
  },
}

const answers = {
  initialize: ({ protocolVersion }) => ({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'tools-example', version: '1.0.0' } }),
  ping: () => ({}),
  'tools/list': () => ({ tools: Object.entries(tools).map(([name, { description, inputSchema }]) => ({ name, description, inputSchema })) }),
  async 'tools/call'({ name, arguments: input = {} }) {
    try {
      return { content: [{ type: 'text', text: await tools[name].run(input) }] }
    } catch (e) {
      return { isError: true, content: [{ type: 'text', text: e.message }] }
    }
  },
}

const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`)
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line)
  // A message without an id wants no answer.
  if (id === undefined) continue
  if (answers[method]) send({ id, result: await answers[method](params ?? {}) })
  else send({ id, error: { code: -32601, message: `There is no method ${method}.` } })
}
