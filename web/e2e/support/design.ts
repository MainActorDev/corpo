// A story with the Designer: two pages, the pick of the owner, and one more task that gets only the picked page.
import { stepsBefore } from '../../../server/test/support/fakes.ts'
import { fakeCamera, type FakeCamera } from '../../../server/test/support/camera.ts'
import type { DecisionAnswer, QuestionsAnswer } from '../../../server/src/api-types.ts'
import type { Page } from '@playwright/test'
import { ready, send } from './company.ts'
import { call, plays, roleOf, story, type Answer, type ModelRequest, type Outside } from './outside.ts'
import type { Site } from './site.ts'
import { api, expect, test as base } from './test.ts'

export const DESIGN = 'Design the landing page'
export const NEXT = 'Write the texts for the picked page'
export const WHICH = 'Which page says better what Corpo does?'
export const NAMES = [['One day on paper', 'The whole board'], ['Short and calm', 'Both in one']] as const
type Letter = 'A' | 'B'

/** A tall page with something that can only be seen inside it. */
export const pageOf = (letter: Letter, round = 1): string => `<!doctype html>
<html lang="en"><head><title>${letter}</title><style>body{margin:0;font:20px sans-serif;background:${letter === 'A' ? '#f4f1ea' : '#12233a'};color:${letter === 'A' ? '#222' : '#eee'}}section{padding:80px;min-height:700px}</style></head>
<body><section><h1 id="seen">Page ${letter} of round ${round}</h1><p>What Corpo does.</p></section><section><h2 id="end">The end of page ${letter}</h2></section></body></html>`

const save = (letter: Letter, round: number) => call('save_direction', { direction: letter, name: NAMES[round - 1]![letter === 'A' ? 0 : 1], line: `Direction ${letter}, drawn in round ${round}.`, html: pageOf(letter, round) })
const round = (n: number) => [save('A', n), save('B', n), call('look_at_pages'), call('show_directions', { question: WHICH })]
/** Two rounds. A look that cannot be had is skipped by the tools, and the script goes on. */
export const designs = [...round(1), ...round(2)]

const picked = (r: ModelRequest) => {
  const m = /"(design\/direction-[ab]\.html)" version (\d+) \(picked by the owner\)/.exec(r.messages[1]!.content ?? '')
  return m ? [{ path: m[1]!, version: Number(m[2]) }] : []
}
const step = (reason: string, tasks: object[]) => call('start_step', { reason, tasks })
const design = (files: object[] = []) => step('The page can be drawn now.', [{ agent: 'Designer', title: DESIGN, instructions: 'Draw two directions for the landing page.', files }])
const next = (r: ModelRequest) => step('You picked a page, so its texts come next.', [{ agent: 'Product Manager', title: NEXT, instructions: 'Write docs/texts.md for the page.', files: picked(r) }])
const texts = [call('write_file', { path: 'docs/texts.md', content: '# Texts\n' }), { ...call('hand_in'), text: 'The texts are ready.' }]

/** Only the Designer and what follows. `long` has the Researcher and the Product Manager before. */
export const designStory = (long = false): Answer => r => {
  const role = roleOf(r)
  if (role === 'designer') return plays({ designer: designs })(r)
  if (role === 'manager' && r.messages.some(m => m.content?.includes('docs/texts.md'))) return plays({ manager: texts })(r)
  if (role !== 'coordinator') return story(r)
  const n = stepsBefore(r) - (long ? 2 : 0)
  if (n < 0) return story(r)
  return n === 0 ? design(long ? [{ path: 'docs/brief.md', version: 1 }] : []) : n === 1 ? next(r) : call('finish', { message: 'The texts of the picked page are in docs/texts.md.' })
}

/** The page camera works in the folder of the test server. */
export const test = base.extend<{ camera: FakeCamera }>({
  program: 'real',
  camera: [async ({ site }, use) => {
    const camera = fakeCamera(site.dir)
    await use(camera)
    camera.close()
  }, { auto: true }],
})

export const questionsOf = async (page: Page) => (await api<QuestionsAnswer>(page, '/api/questions')).questions
/** Waits until the owner is asked to pick, and gives the address of that page. */
export async function untilAsked(page: Page, round = 1): Promise<{ id: string; path: string; thread: string; project: string; answer: () => Promise<DecisionAnswer> }> {
  await expect.poll(async () => (await questionsOf(page)).find(q => q.decision)?.decision?.round, { timeout: 60_000 }).toBe(round)
  const q = (await questionsOf(page)).find(x => x.decision)!
  return { id: q.id, path: `/projects/${q.projectId}/decide/${q.id}`, thread: `/projects/${q.projectId}/${q.threadId}`, project: `/projects/${q.projectId}`, answer: () => api<DecisionAnswer>(page, `/api/decisions/${q.id}`) }
}
/** Signed in, and the Designer has asked. */
export async function asked(page: Page, site: Site, outside: Outside, answer: Answer = designStory()) {
  outside.answer = answer
  const id = await ready(page, site)
  await send(page, `/api/projects/${id}/posts`, { text: 'Design the landing page' })
  return untilAsked(page)
}
export const frameOf = (page: Page, letter: Letter) => page.locator(`[data-direction=${letter}]`).frameLocator('iframe')
/** Both frames show their pages. */
export async function untilShown(page: Page, n = 2): Promise<void> { await expect(page.locator('[data-page=shown]')).toHaveCount(n) }
