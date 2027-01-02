// Plugins that are folders: what is refused, the catalogue, install, update and remove, what a page may ask for, and the locked page.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentAnswer, CatalogueAnswer, CataloguePlugin, PluginAsk, PluginBriefsData, PluginInfo, PluginPageAnswer, PluginsAnswer, PluginSchedulesData, SkillAnswer, SkillsAnswer } from '../src/api-types.ts'
import { openDatabase } from '../src/db/open.ts'
import { addSchedule, switchSchedule } from '../src/engine/schedules.ts'
import { changeSkill, importSkill, setUse, skillsOfTask } from '../src/engine/skills.ts'
import { buildPages, pageLinks, PLUGIN_LINK_MS } from '../src/pages/address.ts'
import { LOCK } from '../src/pages/plugin.ts'
import { approve, CATALOGUE_DIR, foldersIn, LIST, openCatalogue } from '../src/plugins/catalogue.ts'
import { checksumOf, checkTwins, isPluginName, KEY, LIMITS, PluginProblem, readFolder } from '../src/plugins/folder.ts'
import { readPlugin, SCHEDULE_BOUNDS } from '../src/plugins/manifest.ts'
import { BOUNDS } from '../src/views/settings.ts'
import { openCompany } from './support/company.ts'
import { standIn } from './support/model.ts'
import { fixed } from './support/models.ts'
import { oldFolder } from './support/old.ts'
import { pluginFiles, SCHEMA, shelf, skillText, writeFiles, yesTo, type Maker } from './support/plugins.ts'
import { peek, tempDir, until } from './support/setup.ts'
import { ORIGIN, PAGES } from './support/web.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
})

const NOW = Date.parse('2027-01-10T12:00:00Z')
const PAGE = `${KEY}/page/`

/** The whole server with a shelf of its own, the second address, and a clock that the test sets. */
async function site(options: { catalogue?: string } = {}) {
  const time = { at: NOW }
  const s = shelf()
  const links = pageLinks(PAGES, () => time.at)
  const c = await openCompany({ now: () => time.at, links, catalogue: options.catalogue ?? s.dir, engine: { modelFor: () => fixed(standIn()) } })
  open.add(c)
  const pages = buildPages({ config: c.config, engine: c.engine, links })
  open.add(pages)
  const b = await c.owner()
  const post = (url: string, body: object = {}) => b.post(url, { requestId: randomUUID(), ...body })
  const get = async <T>(url: string) => { const res = await b.get(url); expect(res.statusCode, res.body).toBe(200); return res.json() as T }
  const entry = async (id = 'sample') => (await get<CatalogueAnswer>('/api/catalogue')).plugins.find(p => p.id === id)!
  const info = async (id = 'sample') => (await get<PluginsAnswer>('/api/plugins')).plugins.find(p => p.id === id)
  const good = async (url: string, body?: object) => { const res = await post(url, body); expect(res.statusCode, res.body).toBe(200); return res.json() }
  const refused = async (url: string, body?: object) => { const res = await post(url, body); return [res.statusCode, res.json().error] }
  const install = async (id = 'sample', more: object = {}) => good(`/api/plugins/${id}/install`, { ...yesTo(await entry(id)), ...more })
  const call = (tool: string, args?: object, id = 'sample') => b.post(`/api/plugins/${id}/call`, { tool, ...(args ? { args } : {}) })
  return {
    ...c, time, shelf: s, pages, b, post, get, entry, info, good, refused, install, call, links,
    skills: async () => (await get<SkillsAnswer>('/api/skills')).skills,
    link: async (id = 'sample') => get<PluginPageAnswer>(`/api/plugins/${id}/page`),
    load: (url: string, headers: Record<string, string> = {}) => pages.inject({ url: url.replace(PAGES, ''), headers: { host: '127.0.0.1:4181', ...headers } }),
    /** A brief of a finished task. */
    brief(id: string, { title = 'T', intro = '', at = time.at, projectId = '' } = {}) {
      const t = c.give(c.researcher, id, 'x', projectId || undefined)
      c.store.write(() => {
        c.store.run('insert into file(id,project_id,path) values(?,?,?)', `f-${id}`, t.projectId, `briefs/${id}.md`)
        c.store.run('insert into file_version(id,file_id,version,sha256,size,task_id,run_id,created_at) values(?,?,1,?,1,?,(select id from run limit 1),1)', `v-${id}`, `f-${id}`, 'a'.repeat(64), t.taskId)
        c.store.run('insert into brief(id,task_id,file_version_id,day,title,intro,created_at) values(?,?,?,?,?,?,?)', id, t.taskId, `v-${id}`, '2027-01-10', title, intro, at)
        c.store.run(`insert into brief_story(brief_id,nr,title,url,source,text,why,topic) values(?,1,'S','https://a.example/','s','t','w','o')`, id)
      })
      return t
    },
  }
}

const problemOf = (fn: () => unknown): string => {
  try { fn() } catch (e) { expect(e).toBeInstanceOf(PluginProblem); return (e as Error).message }
  return 'nothing was refused'
}

describe('the folder', () => {
  const made = (more: Maker['files'] = {}) => { const root = join(tempDir(), 'sample'); writeFiles(root, pluginFiles({ files: more })); return root }
  const LINK = 'This is a link. A plugin holds only real files and folders.'
  const NAME = 'A name may have only the letters a to z, digits, dots, dashes and underscores, and no dot at the end.'
  const KIND = 'A page may have only files of the kinds js, css, png, jpg, webp, svg and woff2.'

  it('is read completely, sorted by path', () => {
    expect(readFolder(made()).map(f => f.path)).toEqual([`${PAGE}main.css`, `${PAGE}main.js`, 'plugin.json', 'skills/sample-skill/SKILL.md'])
  })

  it.each([
    ['.hidden', 'Hidden files cannot be in a plugin.'], ['skills/.git/x', 'Hidden files cannot be in a plugin.', 'skills/.git'], ['a b.txt', NAME], ['caf\u00e9.txt', NAME, null], ['a+b.js', NAME], ['a%2e.js', NAME], ['-a', NAME], ['a.', NAME],
    ['aux.js', 'Windows keeps this name for itself.'], ['skills/COM1', 'Windows keeps this name for itself.'], [`${'a/'.repeat(101)}b`, 'A path may have 200 characters.', 'a/'.repeat(100) + 'a'],
    [`${PAGE}index.html`, KIND], [`${PAGE}a.JS`, KIND], [`${PAGE}deep/x.json`, KIND], [`${PAGE}noend`, KIND],
  ])('refuses the name %s', (path, why, where: string | null = path) => {
    const said = problemOf(() => readFolder(made({ [path]: 'x' })))
    if (where === null) expect(said.endsWith(`: ${why}`)).toBe(true)
    else expect(said).toBe(`${where.slice(0, 200)}: ${why}`)
  })

  it('refuses more than its limits, and takes exactly the limits', () => {
    const big = (n: number) => Buffer.alloc(n, 'x')
    expect(readFolder(made({ 'a.bin': big(LIMITS.file) }))).toHaveLength(5)
    expect(problemOf(() => readFolder(made({ 'a.bin': big(LIMITS.file + 1) })))).toBe('a.bin: A file may have 1 MB.')
    const parts = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`b${i}.bin`, big(LIMITS.file)]))
    expect(problemOf(() => readFolder(made(parts)))).toMatch(/: With this file the plugin is larger than 5 MB\.$/)
    const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`m/${i}.txt`, '']))
    expect(readFolder(made(many(196)))).toHaveLength(200)
    expect(problemOf(() => readFolder(made(many(197))))).toMatch(/: This is one file too many\. A plugin may have 200\.$/)
    const root = made()
    for (let i = 0; i < 200; i++) mkdirSync(join(root, `d${i}`))
    expect(problemOf(() => readFolder(root))).toMatch(/: A plugin may have 200 folders\.$/)
  })

  it('refuses a link to a file, to a folder, and a folder that is a link itself, also when they stay inside', () => {
    const outside = made()
    const file = made()
    symlinkSync(join(outside, 'plugin.json'), join(file, 'x.json'))
    expect(problemOf(() => readFolder(file))).toBe(`x.json: ${LINK}`)
    const inside = made()
    symlinkSync('plugin.json', join(inside, 'x.json'))
    expect(problemOf(() => readFolder(inside))).toBe(`x.json: ${LINK}`)
    const folder = made()
    symlinkSync(join(outside, 'skills'), join(folder, 'more'))
    expect(problemOf(() => readFolder(folder))).toBe(`more: ${LINK}`)
    const itself = join(tempDir(), 'sample')
    symlinkSync(outside, itself)
    expect(problemOf(() => readFolder(itself))).toBe(`The folder: ${LINK}`)
  })

  it('refuses a folder that becomes a link, and a file that is exchanged, while it is read', () => {
    const swap = (path: string, change: (root: string) => void) => {
      const root = made()
      return problemOf(() => readFolder(root, at => { if (at === path) change(root) }))
    }
    // The link leads to the same files, so only the look at the folder itself can find it.
    expect(swap('skills/sample-skill/SKILL.md', root => { renameSync(join(root, 'skills'), `${root}-moved`); symlinkSync(`${root}-moved`, join(root, 'skills')) })).toBe(`skills: ${LINK}`)
    expect(swap('plugin.json', root => { renameSync(join(root, 'plugin.json'), `${root}.json`); symlinkSync(`${root}.json`, join(root, 'plugin.json')) })).toBe(`plugin.json: ${LINK}`)
    expect(swap('plugin.json', root => { rmSync(join(root, 'plugin.json')) })).toBe('plugin.json: It is not there.')
  })

  it('refuses something that is no file, and two names that differ only in capitals', () => {
    const root = made()
    execFileSync('mkfifo', [join(root, 'pipe')])
    expect(problemOf(() => readFolder(root))).toBe('pipe: This is not a normal file.')
    // On this disk both can be the same file, so only the names are checked here.
    expect(problemOf(() => checkTwins(['a/b.js', 'A/b.js']))).toBe('A/b.js: Its name differs from a/b.js only in capitals.')
    expect(problemOf(() => readFolder(join(root, 'none')))).toBe('The folder: It is not there.')
  })

  it('has a checksum over path, length and content, in any order', () => {
    const files = [{ path: 'b', content: Buffer.from('2') }, { path: 'a', content: Buffer.from('11') }]
    const sum = createHash('sha256').update('a\x002\x0011b\x001\x002').digest('hex')
    expect([checksumOf(files), checksumOf([...files].reverse())]).toEqual([sum, sum])
    expect(checksumOf([{ path: 'a', content: Buffer.from('1') }, { path: 'b', content: Buffer.from('12') }])).not.toBe(sum)
  })
})

describe('plugin.json', () => {
  const read = (m: Maker, taken: string[] = []) => readPlugin(Object.entries(pluginFiles(m)).map(([path, c]) => ({ path, content: Buffer.from(c) })), taken)
  const wrong = (m: Maker, taken?: string[]) => problemOf(() => read(m, taken)).replace(`extensions > ${KEY}`, 'PART')
  const raw = (text: string) => wrong({ files: { 'plugin.json': text } })

  it('follows the open format: what it must refuse, report and ignore', () => {
    expect(raw('{')).toBe('plugin.json: This is not JSON.')
    expect(raw('[]')).toBe('plugin.json: It must hold one object.')
    expect(raw('{}')).toMatch(/the field "\$schema" is not right.*the field "name" is not right/)
    expect(wrong({ more: { $schema: SCHEMA.replace('1.1.0', '9.0.0') } })).toContain('Corpo knows only version 1.1.0 of the format')
    expect(wrong({ more: { version: 1 } })).toContain('the field "version" is not right')
    expect(wrong({ more: { author: { name: 'x', phone: '1' } } })).toBe('plugin.json: there is no field "author > phone"')
    expect(wrong({ part: null, more: { extensions: { 'com.example.other': 'x' } } })).toContain('the field "extensions > com.example.other" is not right')
    // Another program's part is not judged, an unknown field is only reported, and a version may be anything.
    const { facts, skills } = read({ part: null, version: 'next one', more: { displayName: ' ', description: 'Two\nlines\u202e', author: { name: 'Ann' }, color: 'red', extensions: { 'com.example.other': { any: [1] } } } })
    expect(facts).toEqual({
      id: 'sample', name: 'sample', version: 'next one', about: 'Two lines', publisher: 'Ann', page: null, data: [], needs: [], services: [], programs: [], tools: [], program: null, schedule: null, notRun: [],
      notes: ['The field "color" in plugin.json is not known and does nothing.'],
    })
    expect(skills.map(s => s.name)).toEqual(['sample-skill'])
    for (const [name, ok] of [['a', true], ['acme.tools', true], ['my-plugin', true], ['My', false], ['-a', false], ['a--b', false], ['a..b', false], ['a.', false], ['', false], ['../x', false], ['a'.repeat(64), true], ['a'.repeat(65), false]] as const) expect([name, isPluginName(name)]).toEqual([name, ok])
    expect(wrong({}, ['sample'])).toBe('plugin.json: The name sample belongs to a plugin of Corpo itself.')
  })

  it('names each mistake in the part of Corpo', () => {
    const page = { title: 'x', script: 'main.js' }
    for (const [part, words] of [
      [{ pages: {} }, 'there is no field "PART > pages"'], [{ page: { ...page, style: 'x' } }, 'there is no field "PART > page > style"'], [{ needs: [{ id: 'a', reason: 'x', why: 1 }] }, 'there is no field "PART > needs > entry 1 > why"'],
      [{ publisher: '' }, 'the field "PART > publisher" is not right'], [{ data: ['briefs.write'] }, '"briefs.write" is nothing that Corpo can give. It knows briefs.read, briefs.mark, schedules.read'], [{ data: ['briefs.read', 'briefs.read'] }, 'has an entry twice'],
      [{ page: { ...page, script: '../main.js' } }, 'must be the name of a file'], [{ page: { ...page, script: 'main.css' } }, 'must end with .js'], [{ services: [{ address: 'http://a.example', reason: 'x' }] }, 'must be only the start of an address'],
      [{ services: [{ address: 'https://a.example/path', reason: 'x' }] }, 'must be only the start of an address'], [{ programs: [{ name: 'ffmpeg', reason: 'x' }] }, '"PART > programs > entry 1 > version"'],
      [{ schedule: { title: 'x', instructions: 'x', time: '24:00', days: [1], minutes: 10, dollars: 1 } }, 'must be a time'], [{ schedule: { title: 'x', instructions: 'x', time: '06:00', days: [8], minutes: 10, dollars: 1 } }, 'must be from 1 to 7'],
    ] as const) expect(wrong({ part })).toContain(words)
    expect(wrong({ part: { page: { ...page, script: 'gone.js' } } })).toBe(`${PAGE}gone.js: plugin.json names this file, but it is not there.`)
    expect(wrong({ part: { page: undefined } })).toBe('plugin.json: The field "data" is for a page, and there is no field "page".')
    expect([SCHEDULE_BOUNDS.minutes.min * 60_000, SCHEDULE_BOUNDS.minutes.max * 60_000]).toEqual([BOUNDS.taskMs.min, BOUNDS.taskMs.max])
    expect([SCHEDULE_BOUNDS.dollars.min * 1e6, SCHEDULE_BOUNDS.dollars.max * 1e6]).toEqual([BOUNDS.taskMicros.min, BOUNDS.taskMicros.max])
  })

  it('never runs tools and commands, and leaves out a skill that is not right without losing the others', () => {
    const { facts, skills } = read({ skills: { good: 'x' }, files: { 'mcp.json': '{}', 'hooks.json': '{}', 'skills/other/SKILL.md': skillText('name-of-another'), 'skills/broken/SKILL.md': 'x', 'skills/none/readme.md': 'x', 'skills/good/a.png': Buffer.from([255, 0]), 'skills/good/b.md': 'a\u200bb' } })
    expect(facts.notRun).toEqual(['It brings tools of its own (mcp.json). Corpo does not start them, so agents do not get them. mcp.json must have the fields "$schema" and "mcpServers", and no others.', 'It brings commands that would start by themselves (hooks.json). Corpo never runs them.'])
    expect(skills.map(s => [s.name, s.files.map(f => f.path), s.files[1]?.text])).toEqual([['good', ['SKILL.md', 'b.md'], 'ab']])
    expect(facts.notes.sort()).toEqual([
      '1 character that nobody can see were taken out of skills/good/b.md.', 'The file skills/good/a.png is left out: not a text file.',
      'The skill broken is left out. SKILL.md must start with a line --- and then the name and the description.', 'The skill other is left out. Its name must be the name of its folder.',
    ])
  })
})

describe('the catalogue', () => {
  it('of Corpo itself is up to date', () => {
    const list = JSON.parse(readFileSync(join(CATALOGUE_DIR, LIST), 'utf8')) as unknown
    expect(list, 'Run: node scripts/catalogue.ts').toEqual({ plugins: foldersIn(CATALOGUE_DIR).map(id => approve(CATALOGUE_DIR, id)) })
  })

  it('shows every folder, and a damaged one never hides the others or can be installed', async () => {
    const c = await site()
    for (const id of ['changed', 'fine', 'renamed', 'web-search']) c.shelf.put({ id })
    renameSync(c.shelf.at('renamed'), c.shelf.at('other-name'))
    appendFileSync(c.shelf.at(`changed/${PAGE}main.js`), ' ')
    writeFiles(c.shelf.at('unknown'), pluginFiles({ id: 'unknown' }))
    symlinkSync(c.shelf.at('fine'), c.shelf.at('linked'))
    const { plugins } = await c.get<CatalogueAnswer>('/api/catalogue')
    expect(plugins.map(p => [p.id, p.state, p.problem])).toEqual([
      ['changed', 'damaged', 'Its files are not the ones that were approved.'], ['fine', 'ready', null], ['linked', 'damaged', 'The folder: This is a link. A plugin holds only real files and folders.'],
      ['other-name', 'damaged', 'The folder must have the name of the plugin, renamed.'], ['renamed', 'damaged', 'The folder: It is not there.'], ['unknown', 'damaged', 'It is not in the list of approved plugins.'],
      ['web-search', 'damaged', 'plugin.json: The name web-search belongs to a plugin of Corpo itself.'],
    ])
    const seen = { ...yesTo(plugins[1]!), skills: [] }
    for (const id of ['changed', 'linked', 'other-name', 'renamed', 'unknown', 'web-search']) expect([id, ...await c.refused(`/api/plugins/${id}/install`, seen)]).toEqual([id, 400, 'bad_input'])
    for (const id of ['nothing', '..', '%2e%2e%2ffine', 'catalogue.json']) expect([id, (await c.post(`/api/plugins/${id}/install`, seen)).statusCode]).toEqual([id, 404])
    expect(c.store.all('select * from plugin')).toEqual([])
    writeFileSync(c.shelf.at(LIST), '{')
    expect((await c.entry('fine')).problem).toBe('The list of approved plugins cannot be read.')
    expect(openCatalogue(join(c.shelf.dir, 'gone'), []).all()).toEqual([])
  })

  it('shows all that a plugin says', async () => {
    const c = await site()
    c.shelf.put({ more: { displayName: 'Sample One', description: 'About it.' }, part: {
      data: ['briefs.read', 'schedules.read'], needs: [{ id: 'news-feeds', reason: 'Feeds' }, { id: 'absent', reason: 'More' }], services: [{ address: 'https://api.example.com', reason: 'Weather', key: 'Weather key' }], programs: [{ name: 'ffmpeg', version: '7.1', reason: 'Video' }],
      schedule: { title: 'Daily', instructions: 'Do it.', time: '06:00', days: [7, 1, 1], minutes: 10, dollars: 0.5 },
    } })
    const data: PluginInfo['data'] = [{ id: 'briefs.read', text: 'Read the briefs of all projects, with their stories and your marks' }, { id: 'schedules.read', text: 'See the schedules of agents that use a skill of this plugin: project, title, next start and last run' }]
    const asks: PluginAsk[] = [...data.map(d => ({ ...d, kind: 'data' as const })), { id: 'service https://api.example.com', kind: 'service', text: 'Reach https://api.example.com: Weather. This address can receive everything that the tool is given.' },
      { id: 'key https://api.example.com Weather key', kind: 'key', text: 'Use your key "Weather key" for https://api.example.com' }, { id: 'program ffmpeg 7.1', kind: 'program', text: 'Run the program ffmpeg, version 7.1: Video' }]
    const all = {
      id: 'sample', name: 'Sample One', version: '1.0.0', about: 'About it.', publisher: 'Somebody', page: { title: 'Sample' }, data, asks,
      needs: [{ id: 'news-feeds', reason: 'Feeds', name: 'News feeds', isThere: true }, { id: 'absent', reason: 'More', name: 'absent', isThere: false }],
      services: [{ address: 'https://api.example.com', reason: 'Weather', key: 'Weather key' }], programs: [{ name: 'ffmpeg', version: '7.1', reason: 'Video' }],
      schedule: { title: 'Daily', instructions: 'Do it.', time: '06:00', days: [1, 7], limits: { ms: 600_000, micros: 500_000 } }, notRun: [], notes: [], ownTools: [],
    }
    const entry = await c.entry()
    expect(entry).toEqual({ ...all, state: 'ready', problem: null, checksum: approve(c.shelf.dir, 'sample').checksum, installed: null, newAsks: asks, skills: [{ name: 'sample-skill', description: 'How to do it.', existing: null, changedByYou: false, will: 'add', needsYes: false }], origin: 'catalogue', fileName: null, waitingSince: null, isOlder: null } satisfies CataloguePlugin)
    await c.install()
    const [skill] = await c.skills()
    expect(await c.info()).toEqual({ ...all, kind: 'installed', tools: [], access: [], secret: null, service: null, agents: [], run: null, skills: [{ id: skill!.id, name: 'sample-skill', version: 1, changedByYou: false, canRemove: true }], update: null, installedAt: NOW, origin: 'catalogue', fileName: null, waitingSince: null, isOlder: null } satisfies PluginInfo)
    expect(await c.entry()).toMatchObject({ state: 'installed', installed: { version: '1.0.0', at: NOW }, newAsks: [] })
    // A suggestion never makes a schedule.
    expect(c.store.all('select * from schedule')).toEqual([])
    expect(await c.info('news-feeds')).toMatchObject({ kind: 'corpo', origin: null, publisher: 'Corpo', page: null, skills: [], asks: [], update: null, installedAt: null, tools: [{ name: 'read_feeds' }, { name: 'hand_in_brief' }] })
  })
})

describe('an install', () => {
  it('copies everything, gives no agent anything, and never reads the folder again', async () => {
    const c = await site()
    c.shelf.put()
    const before = c.store.all('select * from agent_skill union all select plugin, agent_id, granted_at, null, null from plugin_access')
    expect(await c.install()).toMatchObject({ version: '1.0.0' })
    expect(c.store.all<{ path: string; content: Buffer }>('select path, content from plugin_file order by path').map(f => [f.path, f.content.toString()])).toEqual(Object.entries(pluginFiles()).sort(([a], [b]) => a < b ? -1 : 1))
    expect(c.store.all('select * from agent_skill union all select plugin, agent_id, granted_at, null, null from plugin_access')).toEqual(before)
    expect(c.store.all('select person_id, allowed from plugin')).toEqual([{ person_id: 'owner', allowed: '["briefs.read"]' }])
    const { url } = await c.link()
    appendFileSync(c.shelf.at(`sample/${PAGE}main.js`), 'changed()')
    expect((await c.load(`${url}main.js`)).body).toBe(`${LOCK}document.title\n`)
    rmSync(c.shelf.dir, { recursive: true })
    expect([(await c.load(url)).statusCode, (await c.call('list_briefs')).statusCode, (await c.info())!.update]).toEqual([200, 200, null])
    expect(await c.refused('/api/plugins/sample/access', { agentId: c.researcher, allowed: true })).toEqual([404, 'not_found'])
  })

  it('takes only exactly what the owner saw', async () => {
    const c = await site()
    c.shelf.put()
    const seen = yesTo(await c.entry())
    for (const more of [{ version: '1.0.1' }, { checksum: 'a'.repeat(64) }, { access: [] }, { access: ['briefs.read', 'briefs.mark'] }, { skills: [] }, { skills: [{ name: 'sample-skill', basedOn: 1 }] }, { skills: [{ name: 'other', basedOn: null }] }]) {
      expect([more, ...await c.refused('/api/plugins/sample/install', { ...seen, ...more })]).toEqual([more, 409, 'changed'])
    }
    // The folder changed after he looked, also when the new one is approved.
    c.shelf.put({ version: '1.0.0', files: { 'more.txt': 'x' } })
    expect(await c.refused('/api/plugins/sample/install', seen)).toEqual([409, 'changed'])
    // A folder of it became a link after he looked.
    const fresh = yesTo(await c.entry())
    renameSync(c.shelf.at('sample/skills'), c.shelf.at('.moved'))
    symlinkSync(c.shelf.at('.moved'), c.shelf.at('sample/skills'))
    expect(await c.refused('/api/plugins/sample/install', fresh)).toEqual([400, 'bad_input'])
    for (const table of ['plugin', 'plugin_file', 'plugin_skill', 'skill']) expect(c.store.all(`select * from ${table}`), table).toEqual([])
  })

  it('happens once, also when it is sent twice at the same time or again', async () => {
    const c = await site()
    c.shelf.put()
    const seen = yesTo(await c.entry())
    const both = await Promise.all([c.post('/api/plugins/sample/install', seen), c.post('/api/plugins/sample/install', seen)])
    expect(both.map(r => r.statusCode).sort()).toEqual([200, 409])
    expect(both.find(r => r.statusCode === 409)!.json()).toMatchObject({ error: 'changed', message: 'sample is already installed in this version. Load the page again.' })
    expect([c.store.all('select id from plugin'), (await c.skills()).map(s => s.version)]).toEqual([[{ id: 'sample' }], [1]])
    c.shelf.put({ id: 'second' })
    const body = { requestId: 'request-same', ...yesTo(await c.entry('second')) }
    const first = (await c.b.post('/api/plugins/second/install', body)).json()
    rmSync(c.shelf.at('second'), { recursive: true })
    expect((await c.b.post('/api/plugins/second/install', body)).json()).toEqual(first)
  })

  it.each(['install', 'update', 'remove'])('leaves all or nothing after a kill at any point (%s)', async what => {
    const s = shelf()
    const dir = tempDir()
    const worker = (kind: string, nth = 0) => spawnSync(process.execPath, [fileURLToPath(new URL('./support/plugin-worker.ts', import.meta.url)), dir, s.dir, kind, String(nth)], { encoding: 'utf8' })
    s.put({ skills: { one: 'x', two: 'x' } })
    if (what !== 'install') expect(worker('install').stdout).toBe('done 1.0.0\n')
    if (what === 'update') s.put({ version: '2.0.0', skills: { one: 'y', three: 'x' }, part: { data: ['briefs.mark'] } })
    const dump = () => { const db = peek(dir); try { return ['plugin', 'plugin_file', 'plugin_skill', 'skill', 'skill_version', 'skill_file', 'event'].map(t => db.all(`select * from ${t}`)) } finally { db.close() } }
    if (what === 'install') openDatabase(join(dir, 'corpo.db')).close()
    const before = dump()
    let kills = 0
    for (let nth = 1; ; nth++) {
      const { signal, stdout, stderr } = worker(what === 'remove' ? 'remove' : 'install', nth)
      if (signal !== 'SIGKILL') { expect(stdout, stderr).toBe(what === 'remove' ? 'done nothing\n' : `done ${what === 'update' ? '2' : '1'}.0.0\n`); break }
      kills++
      expect(dump()).toEqual(before)
    }
    expect(kills).toBeGreaterThan(5)
    expect(dump()).not.toEqual(before)
  })
})

describe('the skills of a plugin', () => {
  it('leave the morning brief of the owner at work: always used, 06:00, without a click', async () => {
    const dir = join(CATALOGUE_DIR, 'morning-brief/skills/morning-brief')
    const text = readdirSync(dir).map(path => ({ path, text: readFileSync(join(dir, path), 'utf8') }))
    for (const isOlder of [false, true]) {
      const c = await site({ catalogue: CATALOGUE_DIR })
      const { store } = c
      const projectId = c.engine.createProject('News')
      const values = { sources: 'https://feed.example/rss', 'most-stories': '3' }
      const { skillId, schedule } = store.write(() => {
        const { skillId } = importSkill(store, isOlder ? text.map(f => f.path === 'example.md' ? { ...f, text: 'Older' } : f) : text, null)
        setUse(store, skillId, c.researcher, { on: true, use: 'always', values })
        const schedule = addSchedule(store, projectId, { agentId: c.researcher, title: 'Brief', instructions: 'SCRIPT write:a.md hand_in', time: '06:00', days: [1, 2, 3, 4, 5, 6, 7], timeZone: 'UTC', limits: { ms: 600_000, micros: 500_000 } })
        switchSchedule(store, schedule, true)
        return { skillId, schedule }
      })
      const use = () => store.all('select * from agent_skill')
      const plan = () => store.all('select * from schedule')
      const before = [use(), plan()]
      expect((await c.entry('morning-brief')).skills).toMatchObject([{ name: 'morning-brief', existing: { id: skillId, version: 1 }, changedByYou: false, will: isOlder ? 'change' : 'same' }])
      await c.install('morning-brief')
      const version = isOlder ? 2 : 1
      expect([use(), plan()]).toEqual(before)
      expect((await c.skills()).map(s => [s.id, s.name, s.version, s.agents.map(a => a.name)])).toEqual([[skillId, 'morning-brief', version, ['Researcher']]])
      expect((await c.info('morning-brief'))!.skills).toEqual([{ id: skillId, name: 'morning-brief', version, changedByYou: false, canRemove: false }])
      expect((await c.get<AgentAnswer>(`/api/agents/${c.researcher}`)).agent.skills).toMatchObject([{ on: true, use: 'always', values }])

      c.engine.start()
      c.time.at = Date.parse('2027-01-11T05:59:00Z')
      c.engine.check()
      expect(store.all('select * from schedule_run')).toEqual([])
      c.time.at += 60_000
      c.engine.check()
      await until('the task is done', () => store.get(`select 1 from schedule_run r join task t on t.id=r.task_id where r.schedule_id=? and t.state='done'`, schedule) !== undefined)
      const { task_id } = store.get<{ task_id: string }>('select task_id from schedule_run')!
      const [kept] = skillsOfTask(store, task_id)
      expect([kept!.version, kept!.use, JSON.parse(kept!.final)]).toMatchObject([version, 'always', values])
      const { result } = (await c.call('my_schedules', {}, 'morning-brief')).json() as { result: PluginSchedulesData }
      expect(result.schedules).toMatchObject([{ id: schedule, state: 'on', nextAt: Date.parse('2027-01-12T06:00:00Z'), lastRun: { result: 'done', lateMs: 0 } }])
      // The skill is older than the plugin, so it stays also when the request says to remove them.
      expect((await c.good('/api/plugins/morning-brief/remove', { withSkills: true })).skills).toEqual([])
      expect([use(), plan()]).toEqual(before)
    }
  })

  const draft = (body: string, name = 'sample-skill') => ({ name, description: 'How to do it.', body, files: [], settings: [], broken: null })

  it('an update changes them, says what the owner changed, and keeps his version in the history', async () => {
    const c = await site()
    const { store } = c
    c.shelf.put()
    await c.install()
    const { id } = (await c.skills())[0]!
    const body = async () => { const { skill } = await c.get<SkillAnswer>(`/api/skills/${id}`); return [skill.name, skill.version, skill.body.trim()] }
    store.write(() => setUse(store, id, c.manager, { on: true, use: 'always', values: {} }))
    // He changed it, and the update has nothing new for this skill: his text stays.
    store.write(() => changeSkill(store, id, 1, draft('Mine.', 'my-name')))
    expect((await c.info())!.skills).toMatchObject([{ name: 'my-name', changedByYou: true }])
    c.shelf.put({ version: '1.1.0' })
    expect(await c.entry()).toMatchObject({ state: 'update', installed: { version: '1.0.0' }, newAsks: [], skills: [{ name: 'sample-skill', existing: { id, name: 'my-name', version: 2 }, changedByYou: true, will: 'keep' }] })
    expect((await c.info())!.update).toEqual({ version: '1.1.0', newAsks: [] })
    await c.install()
    expect([await body(), (await c.info())!.skills[0]!.changedByYou]).toEqual([['my-name', 2, 'Mine.'], true])
    // Now it has: a new version with the text of the plugin, on the same skill although it had another name.
    c.shelf.put({ version: '1.2.0', skills: { 'sample-skill': 'Better.' } })
    const seen = yesTo(await c.entry())
    expect((await c.entry()).skills[0]).toMatchObject({ changedByYou: true, will: 'change' })
    store.write(() => changeSkill(store, id, 2, draft('Mine again.')))
    expect(await c.refused('/api/plugins/sample/install', seen)).toEqual([409, 'changed'])
    expect([(await c.info())!.version, await body()]).toEqual(['1.1.0', ['sample-skill', 3, 'Mine again.']])
    await c.install()
    expect(await body()).toEqual(['sample-skill', 4, 'Better.'])
    expect(store.all('select nr from skill_version where skill_id=? order by nr', id)).toEqual([1, 2, 3, 4].map(nr => ({ nr })))
    expect(store.all('select "on", use from agent_skill where skill_id=?', id)).toEqual([{ on: 1, use: 'always' }])
    expect([(await c.skills()).length, (await c.info())!.skills[0]!.changedByYou, (await c.info())!.installedAt]).toEqual([1, false, NOW])
    expect(await c.refused('/api/plugins/sample/install', yesTo(await c.entry()))).toEqual([409, 'changed'])
  })

  it('stay or go with the plugin, as the request says, and an install after that works', async () => {
    const c = await site()
    const { store } = c
    c.brief('brief-1')
    store.write(() => importSkill(store, [{ path: 'SKILL.md', text: skillText('older', 'Mine.') }], null))
    c.shelf.put({ skills: { older: 'Theirs.', fresh: 'x', shared: 'x' } })
    c.shelf.put({ id: 'second', skills: { shared: 'x' } })
    await c.install()
    await c.install('second')
    expect((await c.info())!.skills.map(s => [s.name, s.canRemove])).toEqual([['fresh', true], ['older', false], ['shared', false]])
    const { url } = await c.link()
    expect(await c.good('/api/plugins/sample/remove', { withSkills: true })).toMatchObject({ removed: true, skills: ['fresh'] })
    expect((await c.skills()).map(s => [s.name, s.version])).toEqual([['older', 2], ['shared', 1]])
    expect([(await c.load(url)).statusCode, (await c.b.get('/api/plugins/sample/page')).statusCode, (await c.call('list_briefs')).json().error, await c.info(), (await c.entry()).state]).toEqual([403, 404, 'not_found', undefined, 'ready'])
    expect([store.all('select id from brief'), store.all(`select * from plugin_file where plugin_id='sample'`)]).toEqual([[{ id: 'brief-1' }], []])
    expect(await c.refused('/api/plugins/sample/remove', { withSkills: false })).toEqual([404, 'not_found'])
    await c.install()
    expect([(await c.load(url)).statusCode, (await c.load((await c.link()).url)).statusCode]).toEqual([403, 200])
    expect((await c.skills()).map(s => s.name)).toEqual(['older', 'shared', 'fresh'])
    await c.good('/api/plugins/sample/remove', { withSkills: false })
    expect((await c.skills()).map(s => s.name)).toEqual(['older', 'shared', 'fresh'])
  })
})

describe('what a page may ask for', () => {
  it('is only what the owner allowed, and a tool that does not exist is another error', async () => {
    const c = await site()
    c.brief('brief-1')
    c.shelf.put()
    expect((await c.call('list_briefs')).json().error).toBe('not_found')
    await c.install()
    const said = async (tool: string, args?: object, id?: string) => { const r = await c.call(tool, args, id); return [r.statusCode, r.json().error] }
    expect(await said('list_briefs')).toEqual([200, undefined])
    for (const [tool, args] of [['mark_brief', { requestId: 'request-1', id: 'brief-1', mark: 'useful' }], ['mark_story', { requestId: 'request-1', id: 'brief-1', nr: 1, mark: 'more' }], ['my_schedules', {}]] as const) expect([tool, ...await said(tool, args)]).toEqual([tool, 403, 'not_allowed'])
    for (const tool of ['nothing', 'constructor', '__proto__', '']) expect([tool, ...await said(tool)]).toEqual([tool, 404, 'unknown_tool'])
    expect(await said('list_briefs', {}, 'news-feeds')).toEqual([404, 'not_found'])
    expect(c.store.all('select mark from brief')).toEqual([{ mark: null }])
  })

  it('ends with an update that takes it away, while the page is open, and a new one waits for a yes', async () => {
    const c = await site()
    c.brief('brief-1')
    c.shelf.put()
    await c.install()
    const { url } = await c.link()
    c.shelf.put({ version: '2.0.0', part: { data: ['briefs.mark'] } })
    const mark = () => c.call('mark_brief', { requestId: randomUUID(), id: 'brief-1', mark: 'useful' })
    const now = async () => [(await c.call('list_briefs')).statusCode, (await mark()).statusCode, (await c.load(url)).statusCode]
    expect((await c.info())!.update).toEqual({ version: '2.0.0', newAsks: [{ id: 'briefs.mark', kind: 'data', text: 'Save your marks on briefs and stories, such as useful, or less like this' }] })
    // Until he says yes the old version goes on.
    expect(await c.refused('/api/plugins/sample/install', { ...yesTo(await c.entry()), access: ['briefs.read'] })).toEqual([409, 'changed'])
    expect(await now()).toEqual([200, 403, 200])
    await c.install()
    expect(await now()).toEqual([403, 200, 403])
  })

  it('gives the briefs of all projects by pages, and marks them as the routes of Corpo do', async () => {
    const c = await site()
    const { projectId } = c.brief('a', { title: 'First', at: 1 })
    c.brief('b', { title: 'Second', at: 2 })
    c.brief('c', { title: 'Third', at: 2, projectId })
    c.shelf.put({ part: { data: ['briefs.read', 'briefs.mark'] } })
    await c.install()
    const list = async (args?: object) => (await c.call('list_briefs', args)).json().result as PluginBriefsData
    expect(await list()).toEqual({ next: null, briefs: [expect.objectContaining({ id: 'c' }), expect.objectContaining({ id: 'b' }), { id: 'a', title: 'First', day: '2027-01-10', createdAt: 1, projectId, projectName: 'p', mark: null }] })
    const ids = async (args: object) => { const { briefs, next } = await list(args); return [briefs.map(b => b.id), next] }
    expect([await ids({ limit: 2 }), await ids({ limit: 2, after: 'b' }), await ids({ limit: 1, after: 'c' }), await ids({ projectId })]).toEqual([[['c', 'b'], 'b'], [['a'], null], [['b'], 'b'], [['c', 'a'], null]])
    const before = c.store.lastEventId()
    const args = { requestId: 'request-mark', id: 'a', nr: 1, mark: 'less' }
    const first = (await c.call('mark_story', args)).json()
    expect(first).toEqual({ result: { saved: true }, asOf: expect.any(String) })
    expect((await c.call('mark_story', args)).json()).toEqual(first)
    expect((await c.call('mark_story', { ...args, mark: 'more' })).json().error).toBe('request_id_used')
    await c.call('mark_brief', { requestId: 'request-brief', id: 'a', mark: 'useful' })
    expect(c.store.all('select type, person_id from event where id>?', before)).toEqual([{ type: 'brief.marked', person_id: 'owner' }, { type: 'brief.marked', person_id: 'owner' }])
    const { result } = (await c.call('get_brief', { id: 'a' })).json()
    expect(result).toEqual({ brief: (await c.get<{ brief: object }>('/api/briefs/a')).brief })
    expect(result.brief).toMatchObject({ mark: 'useful', stories: [{ mark: 'less' }] })
    for (const [tool, bad] of [['list_briefs', { limit: 0 }], ['list_briefs', { limit: 101 }], ['list_briefs', { other: 1 }], ['get_brief', {}], ['mark_brief', { requestId: 'request-x', id: 'a' }], ['mark_story', { ...args, nr: 'x' }]] as const) expect([tool, (await c.call(tool, bad)).json().error]).toEqual([tool, 'bad_input'])
    expect([(await c.call('get_brief', { id: 'none' })).statusCode, (await c.call('list_briefs', { after: 'none' })).statusCode]).toEqual([404, 404])
  })

  it('shows the schedules of agents that use a skill of it, without instructions and costs', async () => {
    const c = await site()
    const { store } = c
    c.shelf.put({ part: { data: ['schedules.read'] } })
    await c.install()
    const { id: skillId } = (await c.skills())[0]!
    const projectId = c.engine.createProject('News')
    const plan = (agentId: string, title: string, on = true) => store.write(() => {
      const id = addSchedule(store, projectId, { agentId, title, instructions: 'SCRIPT write:a.md hand_in', time: '06:00', days: [1, 2, 3, 4, 5, 6, 7], timeZone: 'UTC', limits: { ms: 600_000, micros: 500_000 } })
      if (on) switchSchedule(store, id, true)
      return id
    })
    const [mine, off] = [plan(c.researcher, 'Mine'), plan(c.researcher, 'Off', false)]
    plan(c.manager, 'Not mine')
    const shown = async () => ((await c.call('my_schedules')).json().result as PluginSchedulesData).schedules
    expect(await shown()).toEqual([])
    store.write(() => setUse(store, skillId, c.researcher, { on: true, use: 'fits', values: {} }))
    const base = { projectId, projectName: 'News' }
    const late = { id: mine, ...base, title: 'Mine', state: 'on', nextAt: Date.parse('2027-01-11T06:00:00Z'), lastRun: null }
    const other = { id: off, ...base, title: 'Off', state: 'off', nextAt: null, lastRun: null }
    expect(await shown()).toEqual([late, other])
    c.engine.start()
    c.time.at = Date.parse('2027-01-11T06:07:00Z')
    c.engine.check()
    await until('it is done', () => store.get(`select 1 from schedule_run r join task t on t.id=r.task_id where t.state='done' and r.schedule_id=?`, mine) !== undefined)
    const threadId = store.get<{ id: string }>('select t.thread_id id from schedule_run r join task t on t.id=r.task_id where r.schedule_id=?', mine)!.id
    expect(await shown()).toEqual([{ ...late, nextAt: late.nextAt + 86_400_000, lastRun: { result: 'done', plannedAt: late.nextAt, startedAt: c.time.at, lateMs: 420_000, threadId } }, other])
    store.write(() => { store.run(`update schedule set on_since=null, paused_at=1, paused_why='x' where id=?`, mine) })
    expect((await shown())[0]).toMatchObject({ state: 'paused', nextAt: null })
    store.write(() => setUse(store, skillId, c.researcher, { on: false, use: 'fits', values: {} }))
    expect(await shown()).toEqual([])
  })

  it('has an end: 30 calls in 10 seconds for a plugin and a session, and 1 MB for an answer', async () => {
    const c = await site()
    for (const id of ['sample', 'second']) { c.shelf.put({ id }); await c.install(id) }
    const status = async (b = c.b, id = 'sample') => (await b.post(`/api/plugins/${id}/call`, { tool: 'list_briefs' })).statusCode
    for (let i = 0; i < 30; i++) { expect(await status()).toBe(200); if (i === 0) c.time.at += 4000 }
    const over = await c.call('list_briefs')
    expect([over.statusCode, over.json().error, over.headers['retry-after']]).toEqual([429, 'too_many_calls', '6'])
    expect([await status(c.b, 'second'), await status(await c.owner(1))]).toEqual([200, 200])
    c.time.at += 5999
    expect(await status()).toBe(429)
    c.time.at += 1
    expect([await status(), await status()]).toEqual([200, 429])
    c.time.at += 10_000
    c.brief('large', { intro: 'x'.repeat(1_000_001) })
    expect((await c.call('get_brief', { id: 'large' })).json().error).toBe('too_large')
  })
})

describe('the locked page', () => {
  const csp = (base: string) => `default-src 'none'; script-src ${base}; style-src ${base} 'unsafe-inline'; img-src ${base} data:; font-src ${base} data:; media-src ${base} data:; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors ${ORIGIN}; require-trusted-types-for 'script'; trusted-types 'none'; sandbox allow-scripts`

  it('has a link for 12 hours with letters and digits only, and the whole headers', async () => {
    const c = await site()
    c.shelf.put()
    await c.install()
    const { url, until, ...rest } = await c.link()
    expect([rest, until]).toEqual([{ title: 'Sample', version: '1.0.0', asOf: expect.any(String) }, NOW + 12 * 60 * 60_000])
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:4181\/plugin\/sample\/[a-z0-9]{77}\/$/)
    for (const [name, type, more] of [['', 'text/html; charset=utf-8', {}], ['main.js', 'text/javascript; charset=utf-8', { 'content-disposition': 'attachment' }], ['main.css', 'text/css; charset=utf-8', { 'content-disposition': 'attachment' }], ['-/guide.css', 'text/css; charset=utf-8', { 'content-disposition': 'attachment' }], ['-/Geist.woff2', 'font/woff2', { 'content-disposition': 'attachment' }], ['-/corpo.js', 'text/javascript; charset=utf-8', { 'content-disposition': 'attachment' }]] as const) {
      const res = await c.load(url + name, { cookie: c.b.cookie, origin: 'null' })
      const { 'content-length': _length, date: _date, connection: _connection, ...headers } = res.headers
      expect([name, res.statusCode, headers]).toEqual([name, 200, {
        'content-type': type, ...more, 'content-security-policy': csp(url), 'connection-allowlist': `("${url}*")`,
        'permissions-policy': 'camera=(), microphone=(), geolocation=(), display-capture=(), clipboard-read=(), clipboard-write=(), fullscreen=(), payment=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), publickey-credentials-get=(), identity-credentials-get=(), screen-wake-lock=(), web-share=(), focus-without-user-activation=()',
        'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store', 'x-dns-prefetch-control': 'off', 'access-control-allow-origin': '*',
      }])
    }
    c.time.at += PLUGIN_LINK_MS - 1
    expect((await c.load(url)).statusCode).toBe(200)
    c.time.at += 1
    expect((await c.load(url)).statusCode).toBe(403)
  })

  it('refuses every other address, never leads on, and answers only for its own host', async () => {
    const c = await site()
    for (const id of ['sample', 'second']) { c.shelf.put({ id }); await c.install(id) }
    const { url } = await c.link()
    const signed = url.split('/').at(-2)!
    const status = async (u: string, headers?: Record<string, string>) => (await c.load(u, headers)).statusCode
    const other = signed.replace(/^./, x => x === 'a' ? 'b' : 'a')
    expect(await Promise.all([url.replace('sample', 'second'), url.replace(signed, other), url.replace(signed, signed.slice(0, -1)), url.replace(signed, `${signed}0`), url.replace('sample', 'nothing'), pageLinks(PAGES).forPlugin({ id: 'sample', version: '1.0.0', installation: 'x' }).url].map(u => status(u)))).toEqual([403, 403, 403, 403, 403, 403])
    expect(await Promise.all(['none.js', 'plugin.json', '../plugin.json', '%2e%2e/%2e%2e/plugin.json', '-/none', '-/constructor', `${PAGE}main.js`, 'main.js/'].map(async name => [200, 403].includes(await status(url + name))))).toEqual(Array(8).fill(false))
    expect([await status(url.slice(0, -1)), await status(`${PAGES}/plugin/sample`), await status(`${PAGES}/plugin/`)]).toEqual([404, 404, 404])
    for (const u of [url, `${url}main.js`, `${PAGES}/`, `${PAGES}/page/x`]) expect([u, await status(u, { host: '127.0.0.1:4180' })]).toEqual([u, 421])
    const refusal = await c.load(url.replace(signed, other))
    expect([refusal.headers['content-security-policy'], refusal.headers['content-type']]).toEqual([`default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors ${ORIGIN}; sandbox`, 'text/plain; charset=utf-8'])
    for (const u of [url, url.slice(0, -1), `${PAGES}//evil.example/`]) { const r = await c.load(u); expect([u, r.headers.location, r.headers['set-cookie'], Math.floor(r.statusCode / 100) === 3]).toEqual([u, undefined, undefined, false]) }
  })

  it('has a link only for what is installed now', async () => {
    const c = await site()
    const p = { id: 'sample', version: '1', installation: 'x' }
    const signed = c.links.forPlugin(p).url.split('/').at(-2)!
    expect([p, { ...p, version: '2' }, { ...p, id: 'other' }, { ...p, installation: 'y' }].map(x => c.links.isGoodPlugin(x, signed))).toEqual([true, false, false, false])
    c.shelf.put()
    await c.install()
    const { url } = await c.link()
    c.shelf.put({ version: '1.0.1' })
    expect((await c.load(url)).statusCode).toBe(200)
    await c.install()
    expect([(await c.load(url)).statusCode, (await c.load(`${url}main.js`)).statusCode, (await c.load((await c.link()).url)).statusCode]).toEqual([403, 403, 200])
    c.shelf.put({ id: 'plain', part: null })
    await c.install('plain')
    expect((await c.b.get('/api/plugins/plain/page')).json()).toEqual({ error: 'not_found', message: 'This plugin has no page.' })
  })

  it('is written by Corpo, and nothing from the plugin gets out of its place', async () => {
    const c = await site()
    const evil = `</title><script src=x>"'&amp;`
    c.shelf.put({ more: { displayName: evil, description: evil }, part: { publisher: evil, page: { title: evil, script: 'deep/main.js', styles: ['a.css', 'deep/b.css'] } }, files: { [`${PAGE}deep/main.js`]: '1', [`${PAGE}a.css`]: '', [`${PAGE}deep/b.css`]: '' } })
    await c.install()
    const { url } = await c.link()
    expect((await c.load(url)).body).toBe(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>&#60;/title&#62;&#60;script src=x&#62;&#34;&#39;&#38;amp;</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="-/lock.js"></script>
<style>@import "-/guide.css"; @import "a.css"; @import "deep/b.css";</style>
<script type="module" src="deep/main.js"></script>
</head>
<body><div id="page"></div></body>
</html>
`)
    for (const bad of ['a.js"></script>.js', 'a.js\n.js', '//evil.example/a.js', 'https://evil.example/a.js', './a.js', 'a//b.js']) {
      writeFiles(c.shelf.at('bad'), pluginFiles({ id: 'bad', part: { page: { title: 'x', script: bad } } }))
      expect(problemOf(() => approve(c.shelf.dir, 'bad')), bad).toMatch(/must be the name of a file|is not there/)
    }
  })

  it('has the lock before every script, in the same line, and in a file of its own before all', async () => {
    const c = await site()
    const long = `${'a'.repeat(60)}/${'b'.repeat(60)}/c.js`
    c.shelf.put({ files: { [`${PAGE}part.js`]: 'export const a = 1\n', [`${PAGE}${long}`]: '2', [`${PAGE}a.svg`]: '<svg/>' } })
    await c.install()
    const { url } = await c.link()
    const body = async (name: string) => (await c.load(url + name)).body
    expect(LOCK).not.toContain('\n')
    expect([await body('main.js'), await body('part.js'), await body(long), await body('a.svg')]).toEqual([`${LOCK}document.title\n`, `${LOCK}export const a = 1\n`, `${LOCK}2`, '<svg/>'])
    const first = await body('-/lock.js')
    expect([first.startsWith(LOCK), first.endsWith(`parent.postMessage({corpo:'shown'},"${ORIGIN}");`), first.includes('\n')]).toEqual([true, true, false])
    expect(await body('-/corpo.js')).toBe(LOCK + readFileSync(new URL('../src/pages/corpo.js', import.meta.url), 'utf8'))
  })

  it('has a lock that a script cannot open again', () => {
    // A stand-in for the parts of a browser that it changes. What real browsers make of it is not shown here.
    const made: string[] = []
    const world = `
      class Document { createElement(n) { made.push(n); return n } createElementNS(s, n) { made.push(n); return n } execCommand(c) { made.push(c); return true } }
      class DOMImplementation { createDocument(s, n) { made.push(n); return n } }
      class CustomElementRegistry { define(n, c, o) { made.push(o ? 'extends' : n) } }
      globalThis.RTCPeerConnection = class {}; globalThis.WebTransport = class {}; globalThis.XSLTProcessor = class {};
      Object.assign(globalThis, { Document, DOMImplementation, CustomElementRegistry });`
    const hostile = `
      const d = new Document(), i = new DOMImplementation(), got = []
      const attempt = fn => { try { fn(); got.push('open') } catch (e) { got.push(e.name) } }
      got.push(typeof RTCPeerConnection, typeof WebTransport, typeof XSLTProcessor)
      // Everything that a lock could lean on is changed first.
      RegExp.prototype.test = RegExp.prototype.exec = () => null
      String.prototype.toLowerCase = String.prototype.slice = () => 'div'; String.prototype.lastIndexOf = () => 0
      Array.prototype.map = Array.prototype[Symbol.iterator] = () => []
      Function.prototype.apply = Function.prototype.call = function () { got.push('native'); return this }
      Reflect.apply = f => { got.push('native') }
      for (let k = 0, all = ['link', 'LINK', 'iframe', 'a:link', 'object', 'embed']; k < all.length; k++) { attempt(() => d.createElement(all[k])); attempt(() => d.createElementNS('x', all[k])); attempt(() => i.createDocument('x', all[k], null)) }
      let turn = 0
      attempt(() => d.createElement({ toString: () => turn++ ? 'link' : 'p' }))
      d.createElement('div'); d.createElementNS('x', 'svg'); i.createDocument('x', null, null); d.execCommand('insertHTML', false, '<link>'); d.execCommand('copy')
      new CustomElementRegistry().define('x-y', class {}, { extends: 'link' })
      result = JSON.stringify(got)`
    const box: { made: string[]; result: string } = { made, result: '' }
    runInNewContext(`${world}\n${LOCK}${LOCK}\n${hostile}`, box)
    expect(JSON.parse(box.result)).toEqual(['undefined', 'undefined', 'undefined', ...Array(18).fill('TypeError'), 'open'])
    expect(made).toEqual(['p', 'div', 'svg', null, 'copy', 'x-y'])
  })

  it('looks like the app: the same colours in light and dark, and the same fonts', async () => {
    const at = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url))
    const colours = (css: string, name: string) => [...new RegExp(`^ *${name.replace('.', '\\.')} \\{\\n([^}]*--background:[^}]*)\\}`, 'm').exec(css)![1]!.matchAll(/--([\w-]+): ([^;]+);/g)].map(m => [m[1]!, m[2]!]).filter(([k]) => k !== 'shadcn-ring')
    const [app, guide] = [at('web/src/style.css').toString(), at('server/src/pages/guide.css').toString()]
    for (const [theme, n] of [[':root', 26], ['.dark', 25]] as const) {
      expect(colours(app, theme)).toHaveLength(n)
      expect(colours(guide, theme), theme).toEqual(colours(app, theme))
    }
    expect(at('server/src/pages/Geist.woff2').equals(at('web/src/assets/Geist-Variable.woff2'))).toBe(true)
    expect(at('server/src/pages/GeistMono.ttf').equals(at('web/src/assets/GeistMono-Variable.ttf'))).toBe(true)
  })
})

it('the morning brief is a plugin like every other one', async () => {
  const c = await site({ catalogue: CATALOGUE_DIR })
  const entry = await c.entry('morning-brief')
  expect(entry).toMatchObject({
    state: 'ready', name: 'Morning brief', publisher: 'Corpo', page: { title: 'Morning brief' }, data: [{ id: 'briefs.read' }, { id: 'briefs.mark' }, { id: 'schedules.read' }], notRun: [], notes: [], services: [], programs: [],
    needs: [{ id: 'news-feeds', name: 'News feeds', isThere: true }, { id: 'web-search', name: 'Web search', isThere: true }], skills: [{ name: 'morning-brief', existing: null, will: 'add' }],
    schedule: { time: '06:00', days: [1, 2, 3, 4, 5, 6, 7], limits: { ms: 600_000, micros: 500_000 }, instructions: `Make today's morning brief with your skill morning-brief. Use the topics, sources and length from its settings. Open the page of each story before you write about it. The work is finished when you have handed in the brief.` },
  })
  await c.install('morning-brief')
  expect((await c.load(`${(await c.link('morning-brief')).url}main.js`)).body).toContain(`from './-/corpo.js'`)
})

it('a folder of layout 13 gets the tables, and nothing else changes', async () => {
  const { dataDir } = oldFolder({ layout: 13 })
  const dump = () => { const db = peek(dataDir); const tables = db.all<{ name: string }>(`select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name`).map(t => t.name); const all = new Map(tables.map(t => [t, db.all(`select * from ${t}`)])); const version = db.one('pragma user_version'); const good = [db.one('pragma integrity_check'), db.all('pragma foreign_key_check')]; db.close(); return { all, version, good } }
  const before = dump()
  expect(before.version).toBe(13)
  for (let i = 0; i < 2; i++) {
    openDatabase(join(dataDir, 'corpo.db')).close()
    const after = dump()
    expect([after.version, after.good]).toEqual([15, ['ok', []]])
    for (const [table, rows] of before.all) expect(after.all.get(table), table).toEqual(rows)
    expect([...after.all.keys()].filter(t => !before.all.has(t))).toEqual(['package', 'package_file', 'plugin', 'plugin_file', 'plugin_skill'])
  }
})
