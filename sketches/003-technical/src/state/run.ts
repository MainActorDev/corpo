import { computed, reactive } from 'vue'
import type { DocId, ThreadId } from './types'
import { lines } from './content'
import { threadData } from './data'
import e2eFirst from './sample/e2e-1.txt?raw'
import e2eConfig from './sample/playwright.config.ts?raw'
import emailBefore from './sample/email.before.ts?raw'
import emailTest from './sample/email.test.ts?raw'
import emailNow from './sample/email.ts?raw'
import sectionsMd from './sample/sections.md?raw'
import formTest from './sample/SignupForm.test.ts?raw'
import formVue from './sample/SignupForm.vue?raw'
import signupSpec from './sample/signup.spec.ts?raw'
import signupTs from './sample/signup.ts?raw'
import testFail from './sample/test-1.txt?raw'
import testFixed from './sample/test-2.txt?raw'
import testAll from './sample/test-3.txt?raw'
import { scripts } from './scripts'

/**
 * Every run, step by step. The signup form is here, the other runs are in ./scripts.
 * The files in ./sample are a small project that was really built and tested, so the output, the line
 * numbers and the diff belong together. Sums (tokens, tool time, lines) are counted here, never typed in.
 */

export type ToolName = 'read' | 'list' | 'write' | 'edit' | 'bash' | 'search' | 'open_page' | 'draw' | 'screenshot' | 'browser' | 'read_tasks' | 'write_tasks'
export type StepState = 'ok' | 'failed' | 'running' | 'stopped'
export interface TestCase { name: string, ms: number, state: 'passed' | 'failed' }
export type Body
  = | { type: 'code', path: string, code: string, fresh?: boolean }
    | { type: 'diff', path: string, before: string, after: string }
    | { type: 'terminal', output: string }
    | { type: 'tests', output: string, suites: { file: string, tests: TestCase[] }[], ms: number, trace?: string }
    | { type: 'commit', hash: string, message: string, files: { path: string, add: number }[], output: string }
    | { type: 'tree' }
    | { type: 'results', items: { title: string, url: string, used: boolean }[] }
    | { type: 'page', url: string, text: string[] }
    | { type: 'picture', doc: DocId }
    | { type: 'shots', doc: DocId, sizes: number[] }
    | { type: 'tasks', items: [string, string][] }
export interface Step {
  id: string
  /** Seconds since the run started, and seconds it took. */
  at: number
  took: number
  kind: 'think' | 'say' | 'tool'
  tool?: ToolName
  /** The main argument, or the first words of a thought. */
  arg: string
  text?: string
  state: StepState
  exit?: number
  /** Short result for the row. */
  note?: string
  add?: number
  del?: number
  /** Tokens the model wrote to get here, and tokens the result put back into its context. */
  out: number
  back: number
  body?: Body
  /** For a failed step. */
  cause?: string
  fixedBy?: string
}

export const model = { id: 'glm-5.4', provider: 'Z.ai', context: 200_000 }
export const clock = (s: number) => [s / 3600, s / 60 % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, '0')).join(':')
export const span = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const took = (s: number) => s < 0.1 ? `${Math.round(s * 1000)}ms` : s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, '0')}s`
export const count = (n: number) => n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(1)}k` : `${(n / 1e6).toFixed(2)}M`
export { lines }

const m = (min: number, s: number) => min * 60 + s
const write = (path: string, code: string) => ({ kind: 'tool', tool: 'write', arg: path, state: 'ok', add: lines(code).length, del: 0, back: 38, body: { type: 'code', path, code, fresh: true } } as const)
const passed = (list: [string, number][]): TestCase[] => list.map(([name, ms]) => ({ name, ms, state: 'passed' }))
const emailTests: [string, number][] = [['accepts a full address', 1], ['ignores spaces around the address', 0], ['asks for an address when empty', 0], ['asks for the ending', 0]]
const formTests: [string, number][] = [['shows the problem beside the field', 8], ['moves focus back to the field', 2], ['says when the address is taken', 2], ['confirms after joining', 1]]
const commitOf = (hash: string, message: string, files: [string, string][]) => {
  const list = files.map(([path, code]) => ({ path, add: lines(code).length }))
  const sum = list.reduce((n, f) => n + f.add, 0)
  return { type: 'commit' as const, hash, message, files: list, output: `[signup-form ${hash}] ${message}\n ${list.length} file${list.length > 1 ? 's' : ''} changed, ${sum} insertions(+)\n${list.map(f => ` create mode 100644 ${f.path}`).join('\n')}` }
}
export const firstCommit = commitOf('4be91c7', 'Add signup form', [['src/components/SignupForm.vue', formVue], ['src/lib/email.ts', emailNow], ['src/lib/signup.ts', signupTs], ['test/SignupForm.test.ts', formTest], ['test/email.test.ts', emailTest]])
const lastCommit = commitOf('a07d3e2', 'Add keyboard tests for the signup form', [['e2e/signup.spec.ts', signupSpec]])
export const fix = { path: 'src/lib/email.ts', before: emailBefore, after: emailNow }
export const allTests = [{ file: 'test/email.test.ts', tests: passed(emailTests) }, { file: 'test/SignupForm.test.ts', tests: passed(formTests) }]
export const sources = { form: formVue, sections: sectionsMd }

const steps: Omit<Step, 'id'>[] = [
  { at: 0, took: 14, kind: 'think', arg: 'Read the plan before choosing a layout', text: 'The task says one field and one button. The section plan may say more about the text under the field, so I read that first and look at what is already in the project.', state: 'ok', out: 0, back: 0 },
  { at: m(0, 14), took: 0.012, kind: 'tool', tool: 'read', arg: 'docs/sections.md', state: 'ok', note: `${lines(sectionsMd).length} lines`, out: 310, back: 356, body: { type: 'code', path: 'docs/sections.md', code: sectionsMd } },
  { at: m(0, 19), took: 0.021, kind: 'tool', tool: 'list', arg: '.', state: 'ok', note: '11 files', out: 94, back: 121, body: { type: 'tree' } },
  { at: m(0, 20), took: 41, kind: 'think', arg: 'Keep the email check apart from the form', text: 'The plan asks for errors beside the field and a form that is used twice on the page.\n\nSo: one component, the address check in its own file so it can be tested without a browser, and the request in another. The help line under the field turns into the error, which keeps the layout still.', state: 'ok', out: 0, back: 0 },
  { at: m(1, 21), took: 0.009, out: 1180, ...write('src/lib/email.ts', emailBefore) },
  { at: m(1, 49), took: 0.008, out: 592, ...write('src/lib/signup.ts', signupTs) },
  { at: m(3, 34), took: 0.011, out: 2246, ...write('src/components/SignupForm.vue', formVue) },
  { at: m(3, 35), took: 6, kind: 'say', arg: 'I put the error text beside the field, so nothing jumps.', state: 'ok', out: 0, back: 0 },
  { at: m(4, 12), took: 2.3, kind: 'tool', tool: 'bash', arg: 'pnpm vue-tsc --noEmit', state: 'ok', exit: 0, note: 'no errors', out: 811, back: 24, body: { type: 'terminal', output: '' } },
  { at: m(4, 58), took: 0.008, out: 1012, ...write('test/email.test.ts', emailTest) },
  { at: m(6, 29), took: 0.01, out: 1964, ...write('test/SignupForm.test.ts', formTest) },
  { at: m(6, 41), took: 1.1, kind: 'tool', tool: 'bash', arg: 'pnpm vitest run test/email.test.ts', state: 'failed', exit: 1, note: '1 of 4 failed', out: 243, back: 612, cause: 'The check let "sam@company" through. Nothing looked at the ending.', fixedBy: 'src/lib/email.ts', body: { type: 'tests', output: testFail, ms: 285, trace: 'AssertionError: expected \'\' to be \'Add the ending, like .com\'\n    at test/email.test.ts:17:32', suites: [{ file: 'test/email.test.ts', tests: [...passed(emailTests.slice(0, 3)), { name: 'asks for the ending', ms: 2, state: 'failed' }] }] } },
  { at: m(6, 43), took: 31, kind: 'think', arg: 'The test is right, the check is too loose', text: 'The pattern only wants something on both sides of the @, so "sam@company" passes. The test asks for the right thing, so I leave it alone.\n\nA second check for the ending gives a more useful message than one stricter pattern: the person learns what is missing.', state: 'ok', out: 0, back: 0 },
  { at: m(7, 31), took: 0.009, kind: 'tool', tool: 'edit', arg: 'src/lib/email.ts', state: 'ok', add: 2, del: 0, out: 1124, back: 64, body: { type: 'diff', ...fix } },
  { at: m(7, 38), took: 0.9, kind: 'tool', tool: 'bash', arg: 'pnpm vitest run test/email.test.ts', state: 'ok', exit: 0, note: '4 passed', out: 131, back: 148, body: { type: 'tests', output: testFixed, ms: 149, suites: allTests.slice(0, 1) } },
  { at: m(7, 46), took: 1.2, kind: 'tool', tool: 'bash', arg: 'pnpm vitest run', state: 'ok', exit: 0, note: '8 passed', out: 152, back: 171, body: { type: 'tests', output: testAll, ms: 220, suites: allTests } },
  { at: m(8, 2), took: 0.06, kind: 'tool', tool: 'bash', arg: `git commit -m "${firstCommit.message}"`, state: 'ok', exit: 0, note: firstCommit.hash, out: 327, back: 118, body: firstCommit },
  { at: m(8, 3), took: 24, kind: 'think', arg: 'Unit tests cannot prove the focus order', text: 'The plan says the form must work with a keyboard only. The unit tests run without a real browser, so they say nothing about Tab and Enter. That needs a browser test, at both page widths.', state: 'ok', out: 0, back: 0 },
  { at: m(8, 51), took: 0.01, kind: 'tool', tool: 'read', arg: 'playwright.config.ts', state: 'ok', note: `${lines(e2eConfig).length} lines`, out: 1058, back: 212, body: { type: 'code', path: 'playwright.config.ts', code: e2eConfig } },
  { at: m(10, 21), took: 0.009, out: 1932, ...write('e2e/signup.spec.ts', signupSpec) },
  { at: m(10, 33), took: 3.6, kind: 'tool', tool: 'bash', arg: 'pnpm playwright test', state: 'ok', exit: 0, note: '6 passed', out: 249, back: 377, body: { type: 'terminal', output: e2eFirst } },
  { at: m(10, 37), took: 12, kind: 'think', arg: 'Focus tests can pass by luck, so repeat them', text: 'Six passes once is thin. A focus test that depends on timing would fail now and then, so I run each one 100 times before I hand over.', state: 'ok', out: 0, back: 0 },
  { at: m(10, 52), took: 0, kind: 'tool', tool: 'bash', arg: 'pnpm playwright test --repeat-each=100', state: 'running', out: 402, back: 0, body: { type: 'terminal', output: '' } },
]

/** Measured times of one real pass, in ms, for the three browser tests in turn. */
const times = [330, 144, 111, 200, 160, 119, 191, 148, 109, 192, 155, 131, 220, 147, 109, 191, 149, 109, 192, 121, 160, 185, 152, 110, 225, 145, 117, 205, 117, 108, 205, 117, 118, 184, 120, 121, 184, 148, 108, 197, 143, 110, 184, 111, 106, 186, 116, 118, 191, 107, 105, 204, 148, 113, 211, 135, 122, 186, 111, 112]
const cases = [['5:1', 'tab goes field, then button'], ['12:1', 'enter sends the form'], ['19:1', 'a wrong address keeps focus']] as const
const E2E = 600
/** Seconds for one browser test, start-up included. */
const each = 0.275
const dim = (s: string) => `\u001B[2m${s}\u001B[22m`
const green = (s: string) => `\u001B[32m${s}\u001B[39m`
function e2eLine(i: number) {
  const [at, name] = cases[i % 3]!
  return `  ${green('✓')}  ${dim(`${String(i + 1).padStart(3)} `)}[${i < E2E / 2 ? 'desktop' : 'phone'}] › e2e/signup.spec.ts:${at} › ${name}${dim(` (${times[i % times.length]}ms)`)}`
}
const e2eSeconds = 1 + E2E * each

export const run = reactive({
  id: 'run_8f21c4',
  thread: 'form' as ThreadId,
  branch: 'signup-form',
  elapsed: m(11, 32),
  steps: steps.map((s, i) => ({ ...s, id: `s${String(i + 1).padStart(2, '0')}` })) as Step[],
  /** Browser tests finished in the live step. */
  tested: 0,
  /** The number of tests on screen while the output is paused. */
  held: null as number | null,
})
const live = () => run.steps.findLast(s => s.state === 'running')
const testedAt = (elapsed: number, at: number) => Math.max(0, Math.min(E2E, Math.floor((elapsed - at - 1) / each)))
run.tested = testedAt(run.elapsed, live()!.at)

/** What the live terminal shows. A long output keeps its last 200 lines on screen. */
export function liveOutput(tested: number) {
  const from = Math.max(0, tested - 200)
  const rows = Array.from({ length: tested - from }, (_, i) => e2eLine(from + i))
  const head = from ? [dim(`  ${from} earlier lines`)] : [`${dim('Running ')}${E2E}${dim(' tests using ')}1${dim(' worker')}`, '']
  const tail = tested >= E2E ? ['', `  ${green(`${E2E} passed`)}${dim(` (${(e2eSeconds / 60).toFixed(1)}m)`)}`] : []
  return [...head, ...rows, ...tail].join('\n')
}
export const e2eTotal = E2E

function add(s: Omit<Step, 'id'>) {
  run.steps.push({ ...s, id: `s${String(run.steps.length + 1).padStart(2, '0')}` })
}
/** One second of work. True when the run is finished. */
export function advance(): boolean {
  run.elapsed++
  const s = live()
  if (s) {
    run.tested = testedAt(run.elapsed, s.at)
    if (run.elapsed - s.at < e2eSeconds)
      return false
    Object.assign(s, { state: 'ok', exit: 0, took: e2eSeconds, note: `${E2E} passed`, back: 2840, body: { type: 'terminal', output: liveOutput(E2E) } })
    run.held = null
    return false
  }
  const last = run.steps.at(-1)!
  const since = run.elapsed - last.at - last.took
  if (last.body?.type === 'terminal' && since >= 9)
    add({ at: run.elapsed, took: 0.05, kind: 'tool', tool: 'bash', arg: `git commit -m "${lastCommit.message}"`, state: 'ok', exit: 0, note: lastCommit.hash, out: 214, back: 92, body: lastCommit })
  else if (last.body?.type === 'commit' && since >= 6)
    return true
  return false
}
/** Stop ends the running command. Going on starts it again as a new step. */
export function haltRun() {
  const s = live()
  if (s)
    Object.assign(s, { state: 'stopped', exit: 143, took: run.elapsed - s.at, note: `${run.tested} of ${E2E} passed`, back: 60, body: { type: 'terminal', output: `${liveOutput(run.tested)}\n\nStopped by you (SIGTERM)` } })
  run.held = null
}
export function restartRun() {
  const s = run.steps.at(-1)!
  if (s.state !== 'stopped')
    return
  add({ at: run.elapsed, took: 0, kind: 'tool', tool: 'bash', arg: s.arg, state: 'running', out: 96, back: 0, body: { type: 'terminal', output: '' } })
  run.tested = 0
}

// --- Counted from the steps, for every run ---

const BASE = 7240
export const isCall = (s: Step) => s.kind === 'tool'

/** The ID and the start of each run, and the seconds it has used. All else is counted. */
export const clocks = reactive<Record<string, { id: string, seconds: number, start: string }>>({
  form: { id: run.id, seconds: 0, start: '09:29:40' },
  brief: { id: 'run_c60b17', seconds: m(6, 10), start: '09:35:02' },
  design: { id: 'run_2d9ea5', seconds: m(9, 21), start: '09:23:08' },
  examples: { id: 'run_71f0b8', seconds: m(10, 0), start: '09:08:02' },
  compare: { id: 'run_e41c9d', seconds: m(8, 24), start: '07:46:50' },
  faq: { id: 'run_95a2f3', seconds: m(7, 11), start: '20:58:12' },
  speed: { id: 'run_0b7d46', seconds: m(5, 12), start: '19:24:52' },
  headlines: { id: 'run_d38e60', seconds: m(6, 20), start: '15:15:50' },
  sections: { id: 'run_5ac812', seconds: m(9, 18), start: '10:05:45' },
  logo: { id: 'run_f7219b', seconds: m(11, 5), start: '14:30:04' },
  audience: { id: 'run_a83d5e', seconds: m(9, 2), start: '11:21:08' },
  post: { id: 'run_19c4e7', seconds: 0, start: '' },
  page: { id: 'run_6e02d8', seconds: 0, start: '' },
})
export const elapsedOf = (id: ThreadId) => id === 'form' ? run.elapsed : clocks[id]!.seconds
/** The steps so far. A step that is not over yet is running, or was cut off when its thread stands still. */
export function stepsFor(id: ThreadId): Step[] {
  if (id === 'form')
    return run.steps
  const now = clocks[id]!.seconds
  if (!clocks[id]!.start)
    return []
  const still = reactive(threadData)[id].status !== 'working'
  return (scripts[id] ?? []).filter(s => s.at < now || (!s.at && !still)).map((s, i): Step => {
    const cut = s.at + s.took > now
    return { ...s, id: `s${String(i + 1).padStart(2, '0')}`, state: cut ? still ? 'stopped' : 'running' : s.state ?? 'ok', note: cut ? still ? 'cut off' : undefined : s.note }
  })
}
const sum = (steps: Step[]) => {
  let context = BASE
  let input = 0
  let cached = 0
  let output = 0
  for (const s of steps.filter(isCall)) {
    cached += output ? context - 400 : 0
    input += context
    output += s.out
    context += s.out + s.back
  }
  return { input, cached, output, context }
}
export interface RunFacts { id: string, seconds: number, start: string, input: number, output: number, cached: number, context: number, calls: number, failed: number, tools: number }
export function factsOf(id: ThreadId): RunFacts {
  const steps = stepsFor(id)
  const calls = steps.filter(isCall)
  const seconds = elapsedOf(id)
  const c = clocks[id]!
  const zero = { input: 0, cached: 0, output: 0, context: 0 }
  return { id: c.id, start: c.start, seconds, ...(calls.length ? sum(steps) : zero), calls: calls.length, failed: calls.filter(s => s.state === 'failed').length, tools: calls.reduce((n, s) => n + (s.state === 'running' ? seconds - s.at : Math.min(s.took, seconds - s.at)), 0) }
}
/** What a run is at, or ended with. */
export const stepNow = (id: ThreadId) => stepsFor(id).findLast(s => s.state === 'running') ?? stepsFor(id).at(-1)
/** Progress of the step that is running, only where it can be counted. */
export const progressOf = (id: ThreadId) => id === 'form' && live() ? `${run.tested} of ${E2E}` : ''

const daySeconds = (clock: string) => clock.split(':').reduce((n, x) => n * 60 + Number(x), 0)
/** The clock time some seconds into a run. */
export const timeIn = (id: ThreadId, seconds: number) => clock(daySeconds(clocks[id]!.start) + Math.floor(seconds))
/** The clock time a run ended, or stands at. */
export const endOf = (id: ThreadId) => timeIn(id, elapsedOf(id))
export const startOf = (id: ThreadId) => daySeconds(clocks[id]!.start)
