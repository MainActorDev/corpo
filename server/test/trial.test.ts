// The trial against stand-ins. The real one is never run here.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import type { ModelFields } from '../src/api-types.ts'
import { openDatabase } from '../src/db/open.ts'
import { Store } from '../src/db/store.ts'
import { dayOf } from '../src/engine/limits.ts'
import { chosenModel, openModels } from '../src/models/store.ts'
import { openVault } from '../src/secrets.ts'
import { savedSettings, type ChosenModel } from '../trial/keys.ts'
import { linksOf, MAX_MICROS, MAX_TOKENS, runTrial, zoneAtStartOfDay, type TrialOptions } from '../trial/run.ts'
import { TASKS, type TrialTask } from '../trial/tasks.ts'
import { openSearchChoice } from '../src/plugins/web/service.ts'
import { openCompany, TAVILY_KEY, ZAI_KEY } from './support/company.ts'
import { call, closeFakes, fakeSearxng, fakeTavily, fakeZai, lead, plays, roleOf, type ModelRequest, type Reply } from './support/fakes.ts'
import { GLM, PLAIN, ZAI, ZAI_ADDRESS } from './support/models.ts'
import { oldFolder, OLD_ZAI_KEY } from './support/old.ts'
import { tempDir } from './support/setup.ts'

afterEach(closeFakes)
const SERVER = fileURLToPath(new URL('../', import.meta.url))
const FOUND = 'https://found.example/page'

/** What the owner chose, as the trial reads it from his folder. */
function chosen(model: ModelFields = GLM): ChosenModel {
  const db = openDatabase(join(tempDir(), 'x.db'))
  try {
    const store = new Store(db, Date.now)
    const vault = openVault(join(tempDir(), 'master.key'), true)
    store.write(() => openModels(store, vault).addProvider(ZAI, ZAI_KEY, model))
    return chosenModel(store, vault)!
  } finally { db.close() }
}
async function trial(answer: (r: ModelRequest) => Reply | Promise<Reply>, options: Partial<TrialOptions> = {}) {
  const zai = await fakeZai(answer)
  const tavily = await fakeTavily(() => [{ title: 'Found', url: FOUND, content: 'x' }])
  const lines: string[] = []
  const dir = tempDir()
  lead(ZAI_ADDRESS, zai.baseUrl)
  const results = await runTrial({
    dir, model: chosen(), tavily: TAVILY_KEY, search: { service: 'tavily', address: 'http://127.0.0.1:9', engines: ['google cse'] }, print: l => lines.push(l), tavilyUrl: tavily.url,
    fetchPage: async url => ({ url, kind: 'text', body: 'Text.', cut: false }), ...options,
  })
  return { results, lines, zai, tavily, dir }
}
const write = (text: string) => [call('write_file', { path: 'docs/x.md', content: text }), call('hand_in')]
const good = plays({
  researcher: [call('web_search', { query: 'x' }), call('web_read', { url: FOUND }), call('read_file', { path: 'none.md' }), ...write(`It is so ([source](${FOUND})), and [this](https://never-opened.example/x) too.`)],
  manager: write('A brief.'),
})
const chat = (r: ModelRequest): Reply => r.messages.at(-1)!.content!.includes('reading room open') ? call('answer', { message: 'Until 13:30.' })
  : call('open_threads', { message: 'Go.', threads: [{ agent: 'Researcher', title: 'A', instructions: 'x' }, { agent: 'Product Manager', title: 'B', instructions: 'x', needs: ['A'] }] })

describe('the trial', () => {
  it('gives ten tasks and tells for each what came out', async () => {
    const { results, lines, zai } = await trial(r => roleOf(r) === 'coordinator' ? chat(r) : good(r))
    expect(TASKS).toHaveLength(10)
    expect(results.map(r => [r.name, r.done])).toEqual(TASKS.map(t => [t.name, true]))
    // Five calls with 1,000 tokens in and 100 out. One tool call failed, and one of two links was opened.
    expect(results[0]).toEqual({ name: TASKS[0]!.name, done: true, note: '', failedCalls: 1, ms: expect.any(Number), tokens: 5500, micros: 9200, links: { all: 2, opened: 1 } })
    expect(results[7]).toMatchObject({ note: 'answered in the chat', links: { all: 0 } })
    expect(results[9]).toMatchObject({ note: '2 threads', tokens: 8 * 1100 })
    expect(lines[0]).toBe(' 1. One fact with its source: done')
    expect(lines[1]).toMatch(/^ {4}failed tool calls 1, \d+ s, 5500 tokens, \$0\.0092, links opened 1 of 2$/)
    expect(lines.at(-1)).toContain('10 of 10 done.')
    // The files that belong to a task are there for its agent, and "earlier work" never ran.
    expect(JSON.stringify(zai.requests.find(r => r.messages[1]!.content!.includes('A brief from notes')))).toContain('docs/notes.md')
    expect(JSON.stringify(zai.requests)).not.toContain('Earlier work\\n')
    expect(lines.join('\n')).not.toContain('planted')
  })

  it('searches through the service that the owner chose, and only there', async () => {
    const searxng = await fakeSearxng(() => [{ title: 'Found', url: FOUND, content: 'x' }])
    const { results, lines, tavily } = await trial(good, { search: { service: 'searxng', address: searxng.url, engines: ['google cse'] }, tasks: TASKS.slice(0, 1) })
    expect(results).toMatchObject([{ done: true, links: { all: 2, opened: 1 } }])
    expect([searxng.requests.length, tavily.requests.length]).toEqual([1, 0])
    expect(lines.at(-1)).toMatch(/ 1 searches\.$/)
    const other = await trial(good, { tasks: TASKS.slice(0, 1) })
    expect([searxng.requests.length, other.tavily.requests.length]).toEqual([1, 1])
    expect(other.lines.at(-1)).toMatch(/ 1 searches, 1 credits\.$/)
  })

  it('says why a task is not done', async () => {
    const tasks: TrialTask[] = [
      { name: 'No link', to: 'researcher', links: true, text: 'x' }, { name: 'Talks only', to: 'product-manager', text: 'x' }, { name: 'Asks', to: 'product-manager', text: 'x' },
      { name: 'Wrong decision', to: 'chat', expect: 'threads', text: 'Until when is the reading room open?' }, { name: 'Refused', to: 'researcher', text: 'refuse me' },
    ]
    const { results } = await trial(r => {
      const text = r.messages[1]!.content!
      if (roleOf(r) === 'coordinator') return chat(r)
      if (text.includes('refuse me')) return { status: 401 }
      if (text.includes('Talks only')) return { text: 'Done!' }
      if (text.includes('Asks')) return plays({ manager: [call('ask_owner', { question: 'Who?', choices: ['A', 'B'] }), ...write('x')] })(r)
      return plays({ researcher: write('No link here.') })(r)
    }, { tasks })
    expect(results.map(r => [r.name, r.done, r.note])).toEqual([
      ['No link', false, 'the result holds no link'], ['Talks only', false, expect.stringContaining('without handing in')], ['Asks', true, ''],
      ['Wrong decision', false, 'it opened no thread'], ['Refused', false, expect.stringContaining('did not accept the key')],
    ])
    expect(results[4]).toMatchObject({ tokens: 0, micros: 0 })
  })

  it('never passes its limit for everything together, whatever the calls cost', async () => {
    expect(MAX_MICROS).toBe(2_000_000)
    let real = 0
    // Every answer is as long as it may be, and nobody ever hands in.
    const { results, lines } = await trial(r => {
      real += 1000 * 1.4 + Number(r.max_tokens) * 4.4
      return { ...call('list_files'), usage: { in: 1000, out: Number(r.max_tokens) } }
    })
    expect(results.every(r => !r.done)).toBe(true)
    const total = results.reduce((n, r) => n + r.micros, 0)
    expect(total).toBeLessThanOrEqual(MAX_MICROS)
    expect(real).toBeLessThanOrEqual(MAX_MICROS)
    // It got close, so the limit is what stopped it, and the last tasks made no call.
    expect(total).toBeGreaterThan(MAX_MICROS * 0.9)
    expect(results.at(-1)).toMatchObject({ micros: 0, note: expect.stringContaining('spent today') })
    expect(lines.at(-1)).toContain('of at most $2.0000')
  })

  it('stops at its token limit when the model has no price, and shows no amount', async () => {
    let real = 0
    const { results, lines } = await trial(r => {
      real += 1000 + Number(r.max_tokens)
      return { ...call('list_files'), usage: { in: 1000, out: Number(r.max_tokens) } }
    }, { model: chosen({ ...PLAIN, price: null }) })
    expect(results.every(r => !r.done && r.micros === 0)).toBe(true)
    expect(real).toBeLessThanOrEqual(MAX_TOKENS)
    expect(real).toBeGreaterThan(MAX_TOKENS * 0.9)
    expect(results.at(-1)!.note).toBe('the token limit of the trial is reached')
    expect(lines.join('\n')).not.toContain('$')
    expect(lines.at(-1)).toContain('of at most 2,000,000 tokens. The cost is not measured, because the model has no price')
  })

  it('counts its day from a zone where the day has just begun', () => {
    for (let hour = 0; hour < 24; hour++) {
      const now = Date.UTC(2026, 11, 29, hour, 59)
      const zone = zoneAtStartOfDay(now)
      expect(dayOf(now + 22 * 3600_000, zone), `${hour}: ${zone}`).toBe(dayOf(now, zone))
    }
  })

  it('finds each link once, without the marks around it', () => {
    expect(linksOf('[a](https://a.example/x), https://a.example/x. <https://b.example/y_(z)> | https://c.example/ |')).toEqual(['https://a.example/x', 'https://b.example/y_(z)', 'https://c.example/'])
  })
})

describe('the keys for the trial', () => {
  it("come from the owner's folder, which stays exactly as it was", async () => {
    const zai = await fakeZai(() => ({ status: 500 }))
    const c = await openCompany({ zai })
    // Also while the server runs and the newest changes are not in the main file yet.
    const state = () => readdirSync(c.dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name)).sort().map(f => [f, statSync(f).mtimeMs, f.endsWith('.lock') ? '' : readFileSync(f).toString('base64')])
    const before = state()
    expect(savedSettings(c.config)).toMatchObject({ model: { key: ZAI_KEY, p: { address: ZAI_ADDRESS }, m: { model: 'glm-5.4' } }, tavily: TAVILY_KEY, search: { service: 'tavily', address: null } })
    expect(state()).toEqual(before)
    await c.close()
    const closed = state()
    expect(savedSettings(c.config)).toMatchObject({ model: { key: ZAI_KEY }, tavily: TAVILY_KEY, search: { service: 'tavily', address: null } })
    expect(state()).toEqual(closed)
  })

  it('come with the chosen search service', async () => {
    const c = await openCompany({ zai: await fakeZai(() => ({ status: 500 })), searxng: await fakeSearxng() })
    const address = 'http://searxng:8080'
    c.store.write(() => openSearchChoice(c.store, c.config.searxng).save('searxng', address))
    expect(savedSettings(c.config).search).toEqual({ service: 'searxng', address })
    await c.close()
    expect(savedSettings({ dataDir: tempDir(), keyFile: 'none' })).toEqual({ search: { service: 'searxng', address: null } })
  })

  it('come from a folder that the new version never opened, and that folder stays old', () => {
    const { dataDir, keyFile } = oldFolder()
    expect(savedSettings({ dataDir, keyFile })).toMatchObject({ model: { key: OLD_ZAI_KEY, p: { address: ZAI_ADDRESS, name: 'z.ai' }, m: { model: 'glm-5.4', price_in: 1_400_000 } }, search: { service: 'searxng', address: null } })
    const db = new Database(join(dataDir, 'corpo.db'), { readonly: true })
    expect([db.pragma('user_version', { simple: true }), db.prepare('select name from secret').pluck().all()]).toEqual([3, ['zai']])
    db.close()
  })

  it('that are missing end the command with a plain sentence, and nothing is made', () => {
    const dir = tempDir()
    const p = spawnSync(process.execPath, ['trial/main.ts'], { cwd: SERVER, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, CORPO_DATA_DIR: dir } })
    expect([p.status, p.stdout]).toEqual([1, ''])
    expect(p.stderr).toMatch(/^There is no AI model yet, so nothing was called\. .*Settings, AI models\.\n$/)
    expect(readdirSync(dir)).toEqual([])
    expect(existsSync(join(SERVER, '../data-trial'))).toBe(false)
    expect(execFileSync('git', ['check-ignore', 'data-trial/x'], { cwd: join(SERVER, '..'), encoding: 'utf8' })).toBe('data-trial/x\n')
  })
})
