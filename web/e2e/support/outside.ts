// z.ai, OpenAI, Anthropic, Tavily and SearXNG as stand-ins on this machine, and a script that plays the whole company like the approved story.
import { fakeAnthropic } from '../../../server/test/support/anthropic.ts'
import { call, closeFakes, fakeOpenAI, fakeSearxng, fakeTavily, fakeZai, plays, roleOf, stepsBefore, turns, work, type ModelRequest, type Reply } from '../../../server/test/support/fakes.ts'

export { call, plays, roleOf, stepsBefore, turns, work, type ModelRequest, type Reply }
export type Answer = (r: ModelRequest) => Reply | Promise<Reply>

export const FIRST = 'Compare landing page tools'
export const SECOND = 'Write the landing page brief'
export const QUESTION = 'Who should the landing page speak to first?'
export const COMPARISON = '# Three ways to build the landing page\n\nTake the static site. See https://tools.example/list.\n'

const open = (reason: string, agent: string, title: string, instructions: string, files: string[] = []) => call('start_step', { reason, tasks: [work(agent, title, files, instructions)] })
const lastWords = (r: ModelRequest) => r.messages.findLast(m => m.role === 'user')?.content?.split(': ').at(-1) ?? ''
/** One message makes two threads, one after the other, one question and two files. The coordinator decides three times. */
export const story = plays({
  coordinator: turns(
    [open('The Researcher compares the tools.', 'Researcher', FIRST, 'Compare three ways and save docs/comparison.md.')],
    [open('The comparison is there, so the Product Manager writes the brief.', 'Product Manager', SECOND, 'Write docs/brief.md from the comparison.', ['docs/comparison.md 1'])],
    [call('finish', { message: 'The brief is ready in docs/brief.md.' })],
  ),
  researcher: [call('web_search', { query: 'ways to build a landing page' }), call('write_file', { path: 'docs/comparison.md', content: COMPARISON }), { ...call('hand_in'), text: 'The comparison is complete.' }],
  manager: [
    call('read_file', { path: 'docs/comparison.md' }), call('ask_owner', { question: QUESTION, choices: ['Owners of small companies', 'Developers'] }),
    r => call('write_file', { path: 'docs/brief.md', content: `# Landing page brief\n\n**Who it is for:** ${lastWords(r)}\n` }), { ...call('hand_in'), text: 'The brief is complete.' },
  ],
})

/** A door that a test opens. Whoever waits at it goes through then. */
export function door() {
  let open = (): void => {}
  const passed = new Promise<void>(done => { open = done })
  let arrive = (): void => {}
  const arrived = new Promise<void>(done => { arrive = done })
  return { open, arrived, wait: () => { arrive(); return passed } }
}

export async function startOutside() {
  const o = { answer: story as Answer }
  const zai = await fakeZai(r => o.answer(r))
  const openai = await fakeOpenAI(r => o.answer(r), 'openai')
  const anthropic = await fakeAnthropic(r => o.answer(r))
  const tavily = await fakeTavily(() => [{ title: 'Tools', url: 'https://tools.example/list', content: 'A list of tools.' }])
  const searxng = await fakeSearxng(() => [{ title: 'Tools', url: 'https://tools.example/list', content: 'A list of tools.' }])
  return Object.assign(o, { zai, openai, anthropic, tavily, searxng, services: { openai: openai.baseUrl, anthropic: anthropic.baseUrl, zai: zai.baseUrl.replace(/\/v4$/, ''), tavily: tavily.url.replace(/\/search$/, ''), searxng: searxng.url }, close: closeFakes })
}
export type Outside = Awaited<ReturnType<typeof startOutside>>
