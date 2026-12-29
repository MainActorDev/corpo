// Plays the agents of the demo. No model is called: the texts are fixed, and the next step follows from the saved history,
// so a restart in the middle goes on at the right place.
import type { Provider, ProviderMessage } from '@mainactordev/steward'
import { CUT, NOT_RUN } from '../src/engine/history.ts'
import type { Price } from '../src/engine/limits.ts'
import { ANSWERED } from '../src/engine/questions.ts'
import { BRIEF_TASK, COMPARISON, COMPARISON_TASK, brief } from './texts.ts'

export const DEMO_MODEL = 'demo-script'
export const DEMO_PRICE: Price = { input: 1_000_000, cachedInput: 100_000, output: 4_000_000 }

interface Turn { say: string; tool: string; args: Record<string, unknown>; seconds: number }

const RESEARCHER: Turn[] = [
  { say: 'I will first see what this project already has.', tool: 'list_files', args: {}, seconds: 2 },
  // This file does not exist. The agent reads the error and goes on without it.
  { say: 'Maybe there are notes from the owner.', tool: 'read_file', args: { path: 'docs/notes.md' }, seconds: 2 },
  { say: 'There are no notes, so I compare the tools from the task itself.', tool: 'write_file', args: { path: 'docs/comparison.md', content: COMPARISON }, seconds: 4 },
  { say: 'I read the file once more before I hand it in.', tool: 'read_file', args: { path: 'docs/comparison.md' }, seconds: 3 },
  { say: 'The comparison is complete.', tool: 'hand_in', args: {}, seconds: 1 },
]

const productManager = (answer: string): Turn[] => [
  { say: 'I will see which files I was given.', tool: 'list_files', args: {}, seconds: 2 },
  { say: 'The comparison is there. I read it first.', tool: 'read_file', args: { path: 'docs/comparison.md' }, seconds: 3 },
  {
    say: 'One thing is not mine to decide, so I ask the owner.', tool: 'ask_owner', seconds: 2,
    args: { question: 'Who should the landing page speak to first?', choices: ['Owners of small companies', 'Developers'] },
  },
  { say: 'Now I can write the brief.', tool: 'write_file', args: { path: 'docs/brief.md', content: brief(answer) }, seconds: 4 },
  { say: 'The brief is complete.', tool: 'hand_in', args: {}, seconds: 1 },
]

/** A turn that was cut by a restart is played again. A failed one is not: the agent has read the error. */
function turnsDone(messages: readonly ProviderMessage[]): number {
  const results = new Map(messages.filter(m => m.role === 'tool').map(m => [m.tool_call_id, m.content]))
  return messages.filter(m => m.role === 'assistant' && m.tool_calls?.every(c => ![CUT, NOT_RUN, undefined].includes(results.get(c.id) ?? undefined))).length
}

export function nextTurn(messages: readonly ProviderMessage[]): Turn {
  const opening = messages.find(m => m.role === 'user')?.content ?? ''
  const answer = messages.findLast(m => m.role === 'user' && m.content?.startsWith(ANSWERED))?.content?.slice(ANSWERED.length) ?? ''
  const turns = opening.includes(BRIEF_TASK.title) ? productManager(answer) : opening.includes(COMPARISON_TASK.title) ? RESEARCHER : []
  return turns[turnsDone(messages)] ?? { say: 'My work is complete.', tool: 'hand_in', args: {}, seconds: 1 }
}

const tokensIn = (value: unknown): number => Math.ceil(JSON.stringify(value).length / 4)

/** `pace` 1 waits 1 to 4 seconds before each answer; tests use less. */
export function demoProvider(pace = 1): Provider {
  return {
    model: DEMO_MODEL,
    async complete(messages, _tools, { signal }) {
      const turn = nextTurn(messages)
      await new Promise<void>((resolve, reject) => {
        const stop = () => { clearTimeout(timer); reject(new Error('stopped')) }
        const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve() }, turn.seconds * 1000 * pace)
        signal?.addEventListener('abort', stop, { once: true })
      })
      const id = `call_${messages.filter(m => m.role === 'assistant').length + 1}`
      const message: ProviderMessage = { role: 'assistant', content: turn.say, tool_calls: [{ id, type: 'function', function: { name: turn.tool, arguments: JSON.stringify(turn.args) } }] }
      return { message, finishReason: 'tool_calls', usage: { promptTokens: tokensIn(messages), completionTokens: tokensIn(message) } }
    },
  }
}
