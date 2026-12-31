// Plays the agents of the demo. No model is called: the texts are fixed, and the next step follows from the saved history,
// so a restart in the middle goes on at the right place.
import { ProviderError, type Provider, type ProviderMessage } from '@mainactordev/steward'
import type { SwitchReason } from '../src/api-types.ts'
import { CUT, NOT_RUN } from '../src/engine/history.ts'
import type { Price } from '../src/engine/limits.ts'
import { ANSWERED } from '../src/engine/questions.ts'
import type { Letter } from '../src/engine/designer.ts'
import { ModelRefusal, NotReached } from '../src/models/refusal.ts'
import { demoPage } from './camera.ts'
import { OPENED } from './skills.ts'
import { BRIEF_TASK, CHAT_ANSWER, CHAT_LIST, CHAT_NOTE, CHAT_POINTS, CHAT_READY, CHAT_REASON, CHAT_TASK, COMPARISON, COMPARISON_TASK, DESIGN_QUESTION, DESIGN_TASK, DIRECTIONS, SAME_AGAIN, brief } from './texts.ts'

export const DEMO_MODEL = 'demo-script'
export const DEMO_PRICE: Price = { input: 1_000_000, cachedInput: 100_000, output: 4_000_000 }
export const DEMO_BACKUP = 'demo-backup'
export const DEMO_BACKUP_PRICE: Price = { input: 3_000_000, cachedInput: 300_000, output: 15_000_000 }

/** What a service would do, for each reason to go on with the backup. The key is removed on the page. */
const FAILURES: Record<Exclude<SwitchReason, 'no_key'>, () => Error> = {
  credit: () => new ModelRefusal('credit', 402), key: () => new ModelRefusal('key', 401), missing: () => new ModelRefusal('missing', 404), busy: () => new ModelRefusal('busy', 429),
  failing: () => new ProviderError('the demo fails', 'PROVIDER_UNAVAILABLE', 500, true), unreachable: () => new NotReached(),
}
/** Fails while `reason` gives one of the reasons above. */
export const failsFor = (provider: Provider, reason: () => string | undefined): Provider => ({
  ...provider,
  complete: async (...call) => {
    const fail = FAILURES[reason() as keyof typeof FAILURES]
    if (fail) throw fail()
    return provider.complete(...call)
  },
})

interface Turn { say: string; tool: string; args: Record<string, unknown>; seconds: number }

const RESEARCHER: Turn[] = [
  { say: 'I will first see what this project already has.', tool: 'list_files', args: {}, seconds: 2 },
  // This file does not exist. The agent reads the error and goes on without it.
  { say: 'Maybe there are notes from the owner.', tool: 'read_file', args: { path: 'docs/notes.md' }, seconds: 2 },
  { say: 'There are no notes, so I search the web.', tool: 'web_search', args: { query: 'ways to build a landing page' }, seconds: 2 },
  { say: 'The search is part of the demo too, so I compare the tools from the task itself.', tool: 'write_file', args: { path: 'docs/comparison.md', content: COMPARISON }, seconds: 4 },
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

const DESIGNER: Turn[] = [
  { say: 'I will see which files I was given.', tool: 'list_files', args: {}, seconds: 2 },
  { say: 'The brief is there. I read it before I draw.', tool: 'read_file', args: { path: 'docs/brief.md' }, seconds: 3 },
  { say: `This fits the skill ${OPENED}. I open it before I draw.`, tool: 'open_skill', args: { name: OPENED }, seconds: 1 },
]
const draw = (letter: Letter, again: boolean): Turn => ({
  say: letter === 'A' ? 'First the quiet direction: one day of work, told from top to bottom.' : 'Now the opposite: the whole company on one board.',
  tool: 'save_direction', args: { direction: letter, name: DIRECTIONS[letter].name, line: again ? SAME_AGAIN : DIRECTIONS[letter].line, html: demoPage(letter) }, seconds: 4,
})
/** Two pages, a look at them, and the question. After "neither" it all comes again. */
function designer(done: number): Turn {
  const first = DESIGNER[done]
  if (first) return first
  const step = done - DESIGNER.length
  const again = step >= 4
  const round: Turn[] = [
    draw('A', again), draw('B', again),
    { say: 'I look at both pages before you do.', tool: 'look_at_pages', args: {}, seconds: 1 },
    { say: 'Nothing is cut, and the two are clearly different.', tool: 'show_directions', args: { question: DESIGN_QUESTION }, seconds: 3 },
  ]
  return round[step % 4]!
}

const CHAT_RESEARCHER: Turn[] = [
  { say: 'I search the web first.', tool: 'web_search', args: { query: 'a question from the project chat' }, seconds: 2 },
  { say: 'Now I write down the answer.', tool: 'write_file', args: { path: 'docs/answer.md', content: CHAT_NOTE }, seconds: 3 },
  { say: 'The answer is complete.', tool: 'hand_in', args: {}, seconds: 1 },
]

const CHAT_MANAGER: Turn[] = [
  { say: 'I see what this project already has.', tool: 'list_files', args: {}, seconds: 2 },
  { say: 'Now I write the list.', tool: 'write_file', args: { path: 'docs/open-points.md', content: CHAT_POINTS }, seconds: 3 },
  { say: 'The list is complete.', tool: 'hand_in', args: {}, seconds: 1 },
]

/** Work goes to two agents at the same time, and their results bring the end. Everything else gets an answer. The real coordinator understands what is meant; this one looks for words. */
function coordinator(messages: readonly ProviderMessage[]): Turn {
  const opening = messages.find(m => m.role === 'user')?.content ?? ''
  const words = messages.filter(m => m.role === 'user').slice(1).map(m => m.content ?? '').join(' ')
  // New words while a request is open belong to it, because a script cannot tell.
  const request = opening.includes('Say with "request"') ? { request: 'same' } : {}
  if (!words) return { say: '', tool: 'finish', args: { message: CHAT_READY }, seconds: 2 }
  return /\b(compare|find|look|research|search|write)\b/i.test(words)
    ? { say: '', tool: 'start_step', args: { reason: CHAT_REASON, tasks: [{ agent: 'Researcher', ...CHAT_TASK }, { agent: 'Product Manager', ...CHAT_LIST }], ...request }, seconds: 2 }
    : { say: '', tool: 'finish', args: { message: CHAT_ANSWER, ...request }, seconds: 2 }
}

/** A turn that was cut by a restart is played again. A failed one is not: the agent has read the error. */
function turnsDone(messages: readonly ProviderMessage[]): number {
  const results = new Map(messages.filter(m => m.role === 'tool').map(m => [m.tool_call_id, m.content]))
  return messages.filter(m => m.role === 'assistant' && m.tool_calls?.every(c => ![CUT, NOT_RUN, undefined].includes(results.get(c.id) ?? undefined))).length
}

export function nextTurn(messages: readonly ProviderMessage[]): Turn {
  const opening = messages.find(m => m.role === 'user')?.content ?? ''
  if (opening.startsWith('You look after the chat')) return coordinator(messages)
  const answer = messages.findLast(m => m.role === 'user' && m.content?.startsWith(ANSWERED))?.content?.slice(ANSWERED.length) ?? ''
  if (opening.includes(DESIGN_TASK.title)) return designer(turnsDone(messages))
  const turns = opening.includes(BRIEF_TASK.title) ? productManager(answer) : opening.includes(COMPARISON_TASK.title) ? RESEARCHER : opening.includes(CHAT_TASK.title) ? CHAT_RESEARCHER : opening.includes(CHAT_LIST.title) ? CHAT_MANAGER : []
  return turns[turnsDone(messages)] ?? { say: 'My work is complete.', tool: 'hand_in', args: {}, seconds: 1 }
}

const tokensIn = (value: unknown): number => Math.ceil(JSON.stringify(value).length / 4)

/** `pace` 1 waits 1 to 4 seconds before each answer; tests use less. A test can also hold an agent after so many steps, until it lets go. */
export function demoProvider(pace = 1, isHeld: (stepsDone: number) => boolean = () => false): Provider {
  return {
    model: DEMO_MODEL,
    async complete(messages, _tools, { signal }) {
      const turn = nextTurn(messages)
      await new Promise<void>((resolve, reject) => {
        const stop = () => { clearTimeout(timer); reject(new Error('stopped')) }
        const answer = () => {
          if (isHeld(turnsDone(messages))) { timer = setTimeout(answer, 50); return }
          signal?.removeEventListener('abort', stop)
          resolve()
        }
        let timer = setTimeout(answer, turn.seconds * 1000 * pace)
        signal?.addEventListener('abort', stop, { once: true })
      })
      const id = `call_${messages.filter(m => m.role === 'assistant').length + 1}`
      const message: ProviderMessage = { role: 'assistant', content: turn.say, tool_calls: [{ id, type: 'function', function: { name: turn.tool, arguments: JSON.stringify(turn.args) } }] }
      return { message, finishReason: 'tool_calls', usage: { promptTokens: tokensIn(messages), completionTokens: tokensIn(message) } }
    },
  }
}
