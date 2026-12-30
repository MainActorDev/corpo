// Gives the ten tasks to the real agents, one after the other, and tells what came out. It works in a folder of its own.
import { join } from 'node:path'
import { makeFirstAgents } from '../src/agents/first.ts'
import { openEngine, type Engine } from '../src/engine/engine.ts'
import { saveVersion } from '../src/engine/tools.ts'
import type { SearchServiceName } from '../src/api-types.ts'
import { openFileStore } from '../src/files.ts'
import { connect, effortFor, type ModelInUse, type ModelRow } from '../src/models/connect.ts'
import { ModelRefusal } from '../src/models/refusal.ts'
import { cleanAddress } from '../src/plugins/web/addresses.ts'
import { webPlugin, type WebParts } from '../src/plugins/web/plugin.ts'
import { searxngSearch } from '../src/plugins/web/searxng.ts'
import { openSearchChoice } from '../src/plugins/web/service.ts'
import { tavilySearch } from '../src/plugins/web/tavily.ts'
import type { ChosenModel } from './keys.ts'
import { TASKS, type TrialTask } from './tasks.ts'

/** For everything together. The engine checks it before every call, with the highest price the call can have. */
export const MAX_MICROS = 2_000_000
/** The limit for everything together when the model has no price. */
export const MAX_TOKENS = 2_000_000
const TASK_MICROS = 400_000
const TASK_MS = 10 * 60_000

export interface TrialOptions {
  dir: string
  /** With its provider and key. */
  model: ChosenModel
  tavily?: string | undefined
  /** What the owner chose. */
  search: { service: SearchServiceName; address: string; engines: readonly string[] }
  print(line: string): void
  /** For tests: other addresses, tasks and limits. */
  tavilyUrl?: string
  fetchPage?: WebParts['fetchPage']
  tasks?: readonly TrialTask[]
  maxMicros?: number
  maxTokens?: number
}

export interface TrialResult {
  name: string
  done: boolean
  /** Why not, or what the coordinator did. */
  note: string
  failedCalls: number
  ms: number
  tokens: number
  micros: number
  links: { all: number; opened: number }
}

/** A zone in which the day has just begun, so that the limit of a day cannot start again during the trial. */
export function zoneAtStartOfDay(now: number): string {
  const hour = new Date(now).getUTCHours()
  // The signs of these names are the other way round: Etc/GMT+5 is five hours behind.
  return hour <= 12 ? `Etc/GMT${hour === 0 ? '' : `+${hour}`}` : `Etc/GMT-${24 - hour}`
}

const dollars = (micros: number) => `$${(micros / 1_000_000).toFixed(4)}`
/** What the trial may use at most: money, or tokens for a model without a price. */
export const atMost = (m: ModelRow, micros: number, tokens: number): string => m.price_in === null ? `at most ${tokens.toLocaleString('en-US')} tokens` : `at most $${micros / 1_000_000}`
const seconds = (ms: number) => `${Math.round(ms / 1000)} s`

/** Puts the files of a task into its project, as if another agent had handed them in. */
function putFiles(engine: Engine, dir: string, projectId: string, agentId: string, files: Record<string, string>): void {
  const { store } = engine
  const disk = openFileStore(join(dir, 'files'), Date.now)
  const { a } = engine.createTasks(projectId, [{ key: 'a', agentId, title: 'Earlier work', instructions: 'Done before the trial.' }])
  const run = store.get<{ id: string }>('select id from run where task_id=?', a!.taskId)!.id
  store.write(() => {
    for (const [path, text] of Object.entries(files)) {
      const content = Buffer.from(text, 'utf8')
      saveVersion(store, { projectId, path, sha256: disk.put(content), size: content.length, lines: text.split('\n').length, taskId: a!.taskId, runId: run })
    }
    store.run(`update run set state='done', ended_at=? where id=?`, store.now(), run)
    store.run(`update task set state='done' where id=?`, a!.taskId)
  })
}

export async function runTrial({ dir, model: { p, m, key }, tavily, search, print, tavilyUrl, fetchPage, tasks = TASKS, maxMicros = MAX_MICROS, maxTokens = MAX_TOKENS }: TrialOptions): Promise<TrialResult[]> {
  let halted = false
  const engine = openEngine({
    dataDir: dir,
    modelFor: (_agentId, routing) => withLimit(connect(p, m, key, effortFor(m, routing))),
    plugins: [webPlugin({ searches: { searxng: searxngSearch({ address: () => search.address, engines: search.engines }), tavily: tavilySearch(() => tavily, tavilyUrl) }, ...(fetchPage ? { fetchPage } : {}) })],
    onHalt: () => { halted = true },
  })
  const { store } = engine
  const hasPrice = m.price_in !== null
  let full = false
  /** Without a price nothing but tokens can stop it. The call itself is already counted here, at its highest number. */
  function withLimit(model: ModelInUse): ModelInUse {
    if (hasPrice) return model
    return { ...model, provider: { ...model.provider, complete: async (...call) => {
      if (store.get<{ n: number }>('select coalesce(sum(tokens),0) n from spend')!.n > maxTokens) {
        full = true
        throw new ModelRefusal('request', 400)
      }
      return model.provider.complete(...call)
    } } }
  }
  const results: TrialResult[] = []
  const tokens = () => store.get<{ n: number }>('select coalesce(sum(tokens),0) n from spend')!.n
  const spent = () => store.get<{ n: number }>('select coalesce(sum(micros),0) n from spend')!.n
  try {
    makeFirstAgents(store, m.model)
    store.write(() => openSearchChoice(store, search).save(search.service))
    const agent = (builtin: string) => store.get<{ id: string }>('select id from agent where builtin=?', builtin)!.id
    engine.setLimits({ runMs: TASK_MS, runMicros: Math.min(TASK_MICROS, maxMicros), dayMicros: maxMicros, atOnce: 1, timeZone: zoneAtStartOfDay(Date.now()) })

    for (const [i, t] of tasks.entries()) {
      const projectId = engine.createProject(`Trial ${i + 1}`)
      // All of this happens in one go, before the engine can look at the queue. So the earlier work never starts.
      if (t.files) putFiles(engine, dir, projectId, agent('product-manager'), t.files)
      const before = store.get<{ n: number }>('select coalesce(max(rowid),0) n from task')!.n
      const from = Date.now()
      if (t.to === 'chat') engine.owner(null).postToProject(`trial-chat-${i}`, projectId, t.text)
      else engine.createTasks(projectId, [{ key: 'a', agentId: agent(t.to), title: t.name, instructions: t.text }])
      if (i === 0) engine.start()

      const mine = () => store.all<{ id: string; state: string; routing: number }>('select id, state, routing from task where rowid>? order by rowid', before)
      let problem = ''
      let asked = 0
      while (!halted && mine().some(x => !['done', 'stopped'].includes(x.state))) {
        for (const q of engine.openQuestions()) {
          // An agent gets an answer. A question of the engine means that something is wrong, so this task ends here.
          if (q.kind === 'agent' && asked++ < 3) engine.answerQuestion(q.id, q.choices[0]?.id ?? 'Decide yourself and go on.')
          else {
            problem ||= q.kind === 'agent' ? 'it asked too often' : q.text
            for (const x of mine()) engine.stopTask(x.id)
          }
        }
        await new Promise(r => setTimeout(r, 20))
      }

      const ids = mine().map(x => x.id)
      const sum = <T>(sql: string) => ids.map(id => store.get<T>(sql, id)!)
      const used = sum<{ tokens: number; micros: number }>('select coalesce(sum(tokens),0) tokens, coalesce(sum(micros),0) micros from spend where task_id=?')
      const failedCalls = sum<{ n: number }>(`select count(*) n from message where task_id=? and kind='tool' and failed=1`).reduce((n, x) => n + x.n, 0)
      const opened = new Set(ids.flatMap(id => store.all<{ url: string; final_url: string }>(`select url, final_url from web_call where task_id=? and kind='read' and state='ok'`, id).flatMap(c => [c.url, cleanAddress(c.final_url)])))
      const texts = ids.flatMap(id => store.all<{ v: string }>(`select v.id v from file_version v where v.task_id=? and v.version=(select max(version) from file_version where file_id=v.file_id and task_id=v.task_id)`, id).map(f => engine.readFile(f.v)!.content.toString('utf8')))
      const links = linksOf(texts.join('\n'))
      const threads = mine().filter(x => !x.routing).length
      const result: TrialResult = {
        name: t.name, failedCalls, ms: Date.now() - from, tokens: used.reduce((n, x) => n + x.tokens, 0), micros: used.reduce((n, x) => n + x.micros, 0),
        links: { all: links.length, opened: links.filter(l => opened.has(l)).length }, done: false, note: '',
      }
      result.note = halted ? 'the disk or the database failed'
        : full && mine().some(x => x.state !== 'done') ? 'the token limit of the trial is reached'
        : problem || (mine().some(x => x.state !== 'done') ? 'it was not finished'
          : t.expect === 'answer' && threads > 0 ? 'it opened a thread instead of an answer'
          : t.expect === 'threads' && threads === 0 ? 'it opened no thread'
          : t.links && links.length === 0 ? 'the result holds no link' : '')
      result.done = result.note === ''
      if (t.to === 'chat' && result.done) result.note = threads ? `${threads} thread${threads > 1 ? 's' : ''}` : 'answered in the chat'
      results.push(result)
      print(`${String(i + 1).padStart(2)}. ${t.name}: ${result.done ? 'done' : 'NOT DONE'}${result.note ? ` (${result.note})` : ''}`)
      print(`    failed tool calls ${result.failedCalls}, ${seconds(result.ms)}, ${result.tokens} tokens, ${hasPrice ? dollars(result.micros) : 'cost not measured'}, links opened ${result.links.opened} of ${result.links.all}`)
      if (halted) break
    }
    const reserved = store.get<{ n: number }>(`select coalesce(sum(micros),0) n from spend where state<>'settled'`)!.n
    const web = store.get<{ searches: number; credits: number }>(`select coalesce(sum(kind='search'),0) searches, coalesce(sum(credits),0) credits from web_call`)!
    print('')
    print(`${results.filter(r => r.done).length} of ${tasks.length} done. ${hasPrice ? `${dollars(spent())} of at most ${dollars(maxMicros)}, of which ${dollars(reserved)} is reserved for calls without numbers` : `${tokens().toLocaleString('en-US')} of ${atMost(m, maxMicros, maxTokens)}. The cost is not measured, because the model has no price`}. ${web.searches} searches${search.service === 'tavily' ? `, ${web.credits} credits` : ''}.`)
    return results
  } finally { await engine.close() }
}

/** The addresses in a text, each once. A link in Markdown ends at its bracket. */
export function linksOf(text: string): string[] {
  const all = new Set<string>()
  for (const [, url] of text.matchAll(/(https:\/\/(?:[^\s<>"'`()[\]|]|\([^\s<>"'`()[\]|]*\))+)/g)) {
    const clean = cleanAddress(url!.replace(/[.,;:!?*_]+$/, ''))
    if (clean) all.add(clean)
  }
  return [...all]
}
