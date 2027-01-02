// Plugins from a file: the package that waits, its install, update and removal, and what it can never take over.
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import type { CatalogueAnswer, LiveChange, PackageSkillsAnswer, PluginPageAnswer, PluginsAnswer, SkillAnswer } from '../src/api-types.ts'
import { openDatabase } from '../src/db/open.ts'
import { addSkill, changeSkill, importSkill, setUse } from '../src/engine/skills.ts'
import { buildPages, pageLinks } from '../src/pages/address.ts'
import { CATALOGUE_DIR } from '../src/plugins/catalogue.ts'
import { checksumOf, KEY } from '../src/plugins/folder.ts'
import { OTHER_MAKER } from '../src/plugins/installed.ts'
import { isOlder, WAITING } from '../src/plugins/packages.ts'
import { openCompany } from './support/company.ts'
import { standIn } from './support/model.ts'
import { fixed } from './support/models.ts'
import { oldFolder } from './support/old.ts'
import { pluginFiles, shelf, skillText, yesTo, type Files, type Maker } from './support/plugins.ts'
import { peek, tempDir } from './support/setup.ts'
import { browser, ORIGIN, PAGES } from './support/web.ts'
import { packed, zipFile } from './support/zip.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
})

const NOW = Date.parse('2027-01-10T12:00:00Z')
const DAY = 86_400_000
const OF_CORPO = 'plugin.json: Corpo brings a plugin with this name itself.'
const sumOf = (files: Files) => checksumOf(Object.entries(files).map(([path, c]) => ({ path, content: Buffer.from(c) })))

async function site(options: { catalogue?: string } = {}) {
  const time = { at: NOW }
  const s = shelf()
  const links = pageLinks(PAGES, () => time.at)
  const c = await openCompany({ now: () => time.at, links, catalogue: options.catalogue ?? s.dir, engine: { modelFor: () => fixed(standIn()) } })
  open.add(c)
  const pages = buildPages({ config: c.config, engine: c.engine, links })
  open.add(pages)
  const b = await c.owner()
  const get = async <T>(url: string) => { const res = await b.get(url); expect(res.statusCode, res.body).toBe(200); return res.json() as T }
  const post = (url: string, body: object = {}) => b.post(url, { requestId: randomUUID(), ...body })
  const send = (zip: Buffer, { fileName = 'sample.zip', requestId = randomUUID() as string, headers = {} as Record<string, string> } = {}) =>
    b.send({ method: 'POST', url: `/api/packages?requestId=${requestId}&fileName=${encodeURIComponent(fileName)}`, payload: zip, headers: { 'content-type': 'application/zip', ...headers } })
  const entry = async (id = 'sample') => (await get<CatalogueAnswer>('/api/catalogue')).plugins.find(p => p.id === id)
  const answer = async (sent: ReturnType<typeof post>) => { const res = await sent; const { error, message } = res.json() as { error?: string; message?: string }; return [res.statusCode, error, message] }
  const good = async (sent: ReturnType<typeof post>) => { const res = await sent; expect(res.statusCode, res.body).toBe(200); return res.json() }
  const tryInstall = async (more: object = {}, id = 'sample') => post(`/api/plugins/${id}/install`, { ...yesTo((await entry(id))!), ...more })
  return {
    ...c, time, shelf: s, b, get, post, send, entry, answer, good, tryInstall,
    upload: (made: Maker = {}, fileName?: string) => good(send(packed(pluginFiles(made)), fileName === undefined ? {} : { fileName })),
    install: (more?: object, id?: string) => good(tryInstall(more, id)),
    info: async (id = 'sample') => (await get<PluginsAnswer>('/api/plugins')).plugins.find(p => p.id === id),
    texts: (id = 'sample') => get<PackageSkillsAnswer>(`/api/packages/${id}/skills`),
    body: async (id: string) => { const { skill } = await get<SkillAnswer>(`/api/skills/${id}`); return [skill.name, skill.version, skill.body.trim()] },
    skill: (name: string) => c.store.get<{ id: string; version: number }>('select id, version from skill where name=? and removed_at is null', name),
    link: async () => (await get<PluginPageAnswer>('/api/plugins/sample/page')).url,
    load: async (url: string) => (await pages.inject({ url: url.replace(PAGES, ''), headers: { host: '127.0.0.1:4181' } })).statusCode,
    /** Everything in the database. */
    dump: () => Object.fromEntries(c.store.all<{ name: string }>(`select name from sqlite_master where type='table' and name not like 'sqlite_%'`).map(t => [t.name, c.store.all(`select * from ${t.name}`)])),
  }
}
type TestSite = Awaited<ReturnType<typeof site>>
const WAITS = { origin: 'file', fileName: 'sample.zip', waitingSince: NOW, isOlder: null }
const draft = (name: string, body: string) => ({ name, description: 'Mine.', body, files: [], settings: [], broken: null })
const mine = (c: TestSite, name: string, body = 'Mine.') => c.store.write(() => importSkill(c.store, [{ path: 'SKILL.md', text: skillText(name, body) }], null)).skillId

describe('an upload', () => {
  it('waits with all its facts, and installs nothing', async () => {
    const c = await site()
    const files = pluginFiles()
    const before = c.dump()
    const done = await c.upload()
    expect(done).toEqual({ id: 'sample', checksum: sumOf(files), asOf: String(c.store.lastEventId()) })
    expect(await c.entry()).toMatchObject({ ...WAITS, id: 'sample', state: 'ready', problem: null, checksum: sumOf(files), installed: null, version: '1.0.0', publisher: 'Somebody', page: { title: 'Sample' }, skills: [{ name: 'sample-skill', will: 'add', needsYes: false }] })
    expect(await c.info()).toBeUndefined()
    expect(c.store.all('select * from package')).toEqual([{ id: 'sample', checksum: sumOf(files), file_name: 'sample.zip', person_id: 'owner', created_at: NOW }])
    expect(c.store.all<{ path: string; content: Buffer }>('select path, content from package_file order by path').map(f => [f.path, f.content.toString()])).toEqual(Object.entries(files).sort(([a], [b]) => a < b ? -1 : 1))
    expect(c.store.all('select type, person_id, data from event order by id desc limit 1')).toEqual([{ type: 'package.added', person_id: 'owner', data: '{"plugin":"sample"}' }])
    const after = c.dump()
    for (const table of Object.keys(before)) if (!['package', 'package_file', 'request', 'event'].includes(table)) expect(after[table], table).toEqual(before[table])
  })

  it('that is bad changes nothing at all, and says which file and why', async () => {
    const c = await site()
    c.shelf.put({ id: 'broken' })
    appendFileSync(c.shelf.at('broken/plugin.json'), ' ')
    c.shelf.put({ id: 'fine' })
    await c.install({}, 'fine')
    await c.upload()
    const before = c.dump()
    const cases: [Buffer, string][] = [
      [Buffer.alloc(0), 'The .zip file: This is not a .zip file, or a part of it is missing.'], [Buffer.from('{}'), 'The .zip file: This is not a .zip file, or a part of it is missing.'],
      [packed({ 'readme.md': 'x' }), 'plugin.json: It must be at the top of the .zip file, or of the only folder in it.'], [packed({ 'plugin.json': '{' }), 'plugin.json: This is not JSON.'],
      [packed(pluginFiles({ files: { [`${KEY}/page/x.html`]: 'x' } })), `${KEY}/page/x.html: A page may have only files of the kinds js, css, png, jpg, webp, svg and woff2.`],
      [zipFile([{ path: 'plugin.json', content: '{}' }, { path: 'a', mode: 0o120777 }]), 'a: This is a link. A plugin holds only real files and folders.'],
      ...['web-search', 'news-feeds', 'broken', 'fine'].map((id): [Buffer, string] => [packed(pluginFiles({ id })), OF_CORPO]),
    ]
    for (const [zip, why] of cases) expect(await c.answer(c.send(zip))).toEqual([400, 'bad_input', why])
    expect(c.dump()).toEqual(before)
    // It stays a plugin of the catalogue when its folder is gone.
    rmSync(c.shelf.at('fine'), { recursive: true })
    c.shelf.approve()
    expect(await c.answer(c.send(packed(pluginFiles({ id: 'fine' }))))).toEqual([400, 'bad_input', OF_CORPO])
  })

  it('cannot take the name of the morning brief, before its install and after it', async () => {
    const c = await site({ catalogue: CATALOGUE_DIR })
    const zip = packed(pluginFiles({ id: 'morning-brief', version: '99.0.0' }))
    expect(await c.answer(c.send(zip))).toEqual([400, 'bad_input', OF_CORPO])
    await c.install({}, 'morning-brief')
    expect(await c.answer(c.send(zip))).toEqual([400, 'bad_input', OF_CORPO])
    expect([await c.entry('morning-brief'), await c.info('morning-brief')]).toMatchObject([{ origin: 'catalogue', state: 'installed', fileName: null }, { origin: 'catalogue', update: null }])
  })

  it('needs the session, this website and its own kind of content, before a byte of it is read', async () => {
    const c = await site()
    const zip = packed(pluginFiles())
    const before = c.dump()
    const host = new URL(ORIGIN).host
    const url = '/api/packages?requestId=request-1&fileName=a.zip'
    const send = (headers: Record<string, string>, payload = zip) => c.answer(c.app.inject({ method: 'POST', url, payload, headers: { host, origin: ORIGIN, 'sec-fetch-site': 'same-origin', cookie: c.b.cookie, 'content-type': 'application/zip', ...headers } }))
    const huge = Buffer.alloc(WAITING.bytes + 1)
    for (const payload of [zip, huge]) {
      for (const cookie of ['', `corpo=${'A'.repeat(43)}`]) expect(await send({ cookie }, payload)).toEqual([401, 'not_signed_in', 'Sign in first.'])
      for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'none' }]) expect(await send(headers, payload)).toEqual([403, 'cross_origin', 'This request came from another website, so it was refused.'])
      for (const type of ['application/json', 'text/plain', 'multipart/form-data; boundary=x', 'application/octet-stream', 'application/x-zip-compressed', '']) expect(await send({ 'content-type': type }, payload)).toEqual([415, 'not_zip', 'Send application/zip.'])
    }
    expect((await c.app.inject({ method: 'POST', url, payload: zip, headers: { host, origin: 'https://evil.example', cookie: c.b.cookie, 'content-type': 'application/zip' } })).statusCode).toBe(403)
    // No other route takes it, and no other route takes so much.
    expect(await c.answer(c.b.send({ method: 'POST', url: '/api/packages/sample/discard', payload: zip, headers: { 'content-type': 'application/zip' } }))).toEqual([415, 'not_json', 'Send application/json.'])
    expect((await c.answer(c.post('/api/packages/sample/discard', { more: 'x'.repeat(300 * 1024) })))[0]).toBe(413)
    expect(await send({}, huge)).toEqual([413, 'too_large', 'This is too large. A request may hold 6 MB.'])
    expect((await send({}, huge.subarray(1)))[1]).toBe('bad_input')
    for (const query of ['', '?fileName=a.zip', '?requestId=request-1', '?requestId=short&fileName=a.zip']) expect((await c.b.send({ method: 'POST', url: `/api/packages${query}`, payload: zip, headers: { 'content-type': 'application/zip' } })).statusCode).toBe(400)
    expect(c.dump()).toEqual(before)
    expect((await send({ 'content-type': 'Application/Zip' }))[0]).toBe(200)
  })

  it('happens once, and its request id counts for this content only', async () => {
    const c = await site()
    const [zip, other] = [packed(pluginFiles()), packed(pluginFiles({ version: '2.0.0' }))]
    const requestId = 'request-same'
    const [first, again] = await Promise.all([c.send(zip, { requestId }), c.send(zip, { requestId })])
    expect([first.statusCode, again.json()]).toEqual([200, first.json()])
    const events = c.store.lastEventId()
    await c.good(c.post('/api/packages/sample/discard'))
    // Sent again after it was thrown away, it gets its first answer and does not come back.
    expect((await c.send(zip, { requestId })).json()).toEqual(first.json())
    expect([await c.entry(), c.store.lastEventId()]).toEqual([undefined, events + 1])
    expect(await c.answer(c.send(other, { requestId }))).toEqual([409, 'request_id_used', 'This request id was already used for something else.'])
    expect(await c.answer(c.send(zip, { requestId, fileName: 'b.zip' }))).toEqual([409, 'request_id_used', 'This request id was already used for something else.'])
    const [kept] = c.store.all<{ what: string; answer: string }>('select what, answer from request where id=?', requestId)
    expect([kept!.what, kept!.answer.length < 200]).toEqual([createHash('sha256').update(JSON.stringify(['upload-package', 'sample.zip', createHash('sha256').update(zip).digest('hex')])).digest('hex'), true])
  })

  it('takes the place of the older one, also when two come at the same time', async () => {
    const c = await site()
    await c.upload({ files: { 'old.txt': 'x' } })
    const old = yesTo((await c.entry())!)
    c.time.at += 1000
    const both = await Promise.all(['2.0.0', '3.0.0'].map(version => c.send(packed(pluginFiles({ version })), { fileName: `${version}.zip` })))
    expect(both.map(r => r.statusCode)).toEqual([200, 200])
    const entry = (await c.entry())!
    expect(both.map(r => (r.json() as { checksum: string }).checksum)).toContain(entry.checksum)
    expect([entry.fileName, entry.waitingSince, c.store.all('select id from package'), c.store.all(`select path from package_file where path='old.txt'`)]).toEqual([`${entry.version}.zip`, NOW + 1000, [{ id: 'sample' }], []])
    // What he saw before is not there any more.
    expect((await c.answer(c.post('/api/plugins/sample/install', old))).slice(0, 2)).toEqual([409, 'changed'])
    expect(c.store.all('select * from plugin')).toEqual([])
  })

  it('keeps only a clean and short name of the file', async () => {
    const c = await site()
    for (const [given, kept] of [['My plugin (1).zip', 'My plugin (1).zip'], ['C:\\fake\\a.zip', 'a.zip'], ['../../etc/b.zip', 'b.zip'], ['a\u202e\u200b\nb.zip', 'a b.zip'], ['', 'package.zip'], ['x/', 'package.zip'], ['x'.repeat(300), 'x'.repeat(100)], [`${'x'.repeat(99)}\u{1f600}.zip`, 'x'.repeat(99)], ['<b>.zip', '<b>.zip']] as const) {
      await c.upload({}, given)
      expect((await c.entry())!.fileName, given).toBe(kept)
    }
  })

  it('finds 10 waiting at most, and each for 7 days at most', async () => {
    const c = await site()
    for (let i = 0; i < 10; i++) { await c.upload({ id: `p${i}` }); c.time.at += 1000 }
    const full = [409, 'too_many_waiting', '10 packages wait for an install already. Throw one away first.']
    expect(await c.answer(c.send(packed(pluginFiles())))).toEqual(full)
    await c.upload({ id: 'p3', version: '2.0.0' })
    await c.good(c.post('/api/packages/p5/discard'))
    await c.upload()
    expect(await c.answer(c.send(packed(pluginFiles({ id: 'p5' }))))).toEqual(full)
    expect((await c.get<CatalogueAnswer>('/api/catalogue')).plugins.map(p => p.id)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p6', 'p7', 'p8', 'p9', 'sample'])

    c.time.at = NOW + 7 * DAY - 1
    await c.b.get('/api/me')
    const seen = yesTo((await c.entry('p0'))!)
    c.time.at += 1
    expect(await c.entry('p0')).toBeUndefined()
    expect((await c.entry('p1'))!.id).toBe('p1')
    expect((await c.answer(c.post('/api/plugins/p0/install', seen))).slice(0, 2)).toEqual([404, 'not_found'])
    expect((await c.answer(c.post('/api/packages/p0/discard'))).slice(0, 2)).toEqual([404, 'not_found'])
    expect((await c.b.get('/api/packages/p0/skills')).statusCode).toBe(404)
    // The check of every minute takes it out of the database, and nobody did that.
    const before = c.store.lastEventId()
    c.engine.start()
    c.engine.check()
    c.engine.check()
    expect(c.store.all(`select id from package where id in ('p0','p1') union all select package_id from package_file where package_id='p0'`)).toEqual([{ id: 'p1' }])
    expect(c.store.all(`select type, data, person_id from event where id>? and type like 'package.%'`, before)).toEqual([{ type: 'package.discarded', data: '{"plugin":"p0"}', person_id: null }])
    await c.upload({ id: 'p5' })
  })

  it('is not thrown away when the owner looked at another one', async () => {
    const c = await site()
    const first = await c.upload() as { checksum: string }
    const second = await c.upload({ version: '1.0.1' }) as { checksum: string }
    expect(second.checksum).not.toBe(first.checksum)
    expect(await c.answer(c.post('/api/packages/sample/discard', { checksum: first.checksum }))).toEqual([409, 'changed', 'Another file of this plugin waits now, so nothing was thrown away.'])
    expect(await c.entry()).toMatchObject({ version: '1.0.1', checksum: second.checksum })
    await c.good(c.post('/api/packages/sample/discard', { checksum: second.checksum }))
    expect(await c.entry()).toBeUndefined()
  })

  it('can be thrown away once', async () => {
    const c = await site()
    await c.upload()
    const body = { requestId: 'request-discard' }
    const first = await c.good(c.b.post('/api/packages/sample/discard', body))
    expect(first).toEqual({ discarded: true, asOf: expect.any(String) })
    expect((await c.b.post('/api/packages/sample/discard', body)).json()).toEqual(first)
    expect(await c.answer(c.post('/api/packages/sample/discard'))).toEqual([404, 'not_found', 'This package does not wait any more.'])
    expect([await c.entry(), c.store.all('select * from package'), c.store.all('select * from package_file')]).toEqual([undefined, [], []])
  })
})

describe('the install of a package', () => {
  it('checks what the owner saw, copies everything, and ends the waiting', async () => {
    const c = await site()
    await c.upload()
    for (const more of [{ version: '1.0.1' }, { checksum: 'a'.repeat(64) }, { access: [] }, { skills: [] }, { skills: [{ name: 'sample-skill', basedOn: 1 }] }]) expect((await c.answer(c.tryInstall(more))).slice(0, 2)).toEqual([409, 'changed'])
    expect([c.store.all('select * from plugin'), c.store.all('select * from skill'), (await c.entry())!.state]).toEqual([[], [], 'ready'])
    const body = { requestId: 'request-install', ...yesTo((await c.entry())!) }
    const first = await c.good(c.b.post('/api/plugins/sample/install', body))
    expect((await c.b.post('/api/plugins/sample/install', body)).json()).toEqual(first)
    expect(c.store.all<{ path: string; content: Buffer }>('select path, content from plugin_file order by path').map(f => [f.path, f.content.toString()])).toEqual(Object.entries(pluginFiles()).sort(([a], [b]) => a < b ? -1 : 1))
    expect([c.store.all('select * from package'), c.store.all('select * from package_file'), await c.entry()]).toEqual([[], [], undefined])
    expect(await c.info()).toMatchObject({ kind: 'installed', origin: 'file', version: '1.0.0', update: null, installedAt: NOW, fileName: null, waitingSince: null, isOlder: null, skills: [{ name: 'sample-skill', canRemove: true }] })
    expect(await c.load(await c.link())).toBe(200)
  })

  it('can be done again after a remove, and the package does not come back by itself', async () => {
    const c = await site()
    for (const version of ['1.0.0', '0.9.0']) {
      await c.upload({ version })
      await c.install()
      const url = await c.link()
      expect(await c.good(c.post('/api/plugins/sample/remove', { withSkills: true }))).toMatchObject({ removed: true, skills: ['sample-skill'] })
      expect([await c.info(), await c.entry(), await c.load(url), (await c.answer(c.post('/api/plugins/sample/install', { version, checksum: '', access: [], skills: [] })))[0]]).toEqual([undefined, undefined, 403, 404])
      for (const table of ['plugin', 'plugin_file', 'plugin_skill', 'package', 'package_file']) expect(c.store.all(`select * from ${table}`), table).toEqual([])
    }
  })

  it('as an update lets the old one go on while it waits, and asks for what is new', async () => {
    const c = await site()
    await c.upload()
    await c.install()
    const url = await c.link()
    const told: LiveChange[] = []
    const out = { writeHead() {}, on() {}, end() {}, destroy() {}, writableLength: 0, write: (text: string) => { const data = /^event: change\ndata: (.*)$/m.exec(text)?.[1]; if (data) told.push(JSON.parse(data) as LiveChange) } }
    c.app.live.open((await c.b.get('/api/me')).json().sessionId as string, out as never, {}, undefined)
    await c.upload({ version: '2.0.0', part: { data: ['briefs.read', 'briefs.mark'] } }, 'two.zip')
    const newAsks = [{ id: 'briefs.mark', kind: 'data', text: 'Save your marks on briefs and stories, such as useful, or less like this' }]
    expect(await c.entry()).toMatchObject({ ...WAITS, fileName: 'two.zip', isOlder: false, state: 'update', installed: { version: '1.0.0', at: NOW }, newAsks })
    expect(await c.info()).toMatchObject({ origin: 'file', version: '1.0.0', update: { version: '2.0.0', newAsks }, fileName: 'two.zip', waitingSince: NOW, isOlder: false })
    const call = async (tool: string) => (await c.b.post('/api/plugins/sample/call', { tool })).statusCode
    expect([await c.load(url), await c.load(`${url}main.js`), await call('list_briefs'), await call('mark_brief')]).toEqual([200, 200, 200, 403])
    expect((await c.answer(c.tryInstall({ access: ['briefs.read'] }))).slice(0, 2)).toEqual([409, 'changed'])
    await c.install()
    expect([await c.load(url), await c.load(await c.link()), await call('mark_brief'), (await c.info())!.version]).toEqual([403, 200, 400, '2.0.0'])
    await c.upload({ version: '1.5.0' })
    await c.good(c.post('/api/packages/sample/discard'))
    await c.good(c.post('/api/plugins/sample/remove', { withSkills: false }))
    // The page of the plugin is named only when it has to stop or to load again.
    const names = (what: string, url: string) => told.filter(e => e.type === what).map(e => e.changed.includes(url))
    for (const url of ['/api/catalogue', '/api/plugins']) expect([url, names('package.added', url), names('package.discarded', url), names('plugin.updated', url), names('plugin.removed', url)]).toEqual([url, [true, true], [true], [true], [true]])
    for (const url of ['/api/plugins/sample/page', '/api/plugins/sample/data']) expect([url, names('package.added', url), names('package.discarded', url), names('plugin.updated', url), names('plugin.removed', url)]).toEqual([url, [false, false], [false], [true], [true]])
  })

  it('says when it is older, and allows that', async () => {
    const c = await site()
    await c.upload({ version: '2.0.0' })
    await c.install()
    for (const [version, older] of [['1.9.9', true], ['2.0.0-beta.1', true], ['2.0.1', false], ['2.0', null], ['', null]] as const) {
      await c.upload({ version })
      expect([version, (await c.entry())!.isOlder, (await c.info())!.isOlder, (await c.entry())!.state]).toEqual([version, older, older, 'update'])
    }
    await c.upload({ version: '1.0.0' })
    await c.install()
    expect((await c.info())!.version).toBe('1.0.0')
    // Exactly what is installed already can wait, but there is nothing to install.
    await c.upload({ version: '1.0.0' })
    expect([(await c.entry())!.state, (await c.info())!.update]).toEqual(['installed', null])
    expect((await c.answer(c.tryInstall())).slice(0, 2)).toEqual([409, 'changed'])
  })

  it('never mixes with the catalogue: a folder with its name offers nothing, and says why', async () => {
    const c = await site()
    await c.upload({ version: '1.0.0' })
    await c.install()
    await c.upload({ version: '1.1.0' })
    c.shelf.put({ version: '9.0.0', skills: { 'sample-skill': 'Of the catalogue.' } })
    const entry = { id: 'sample', name: 'sample', origin: 'catalogue', state: 'installed', problem: OTHER_MAKER, checksum: null, installed: { version: '1.0.0', at: NOW }, version: '', newAsks: [], skills: [], fileName: null }
    expect((await c.get<CatalogueAnswer>('/api/catalogue')).plugins).toMatchObject([entry])
    expect(await c.info()).toMatchObject({ origin: 'file', version: '1.0.0', update: null, fileName: null })
    const wanted = { version: '9.0.0', checksum: sumOf(pluginFiles({ version: '9.0.0', skills: { 'sample-skill': 'Of the catalogue.' } })), access: ['briefs.read'], skills: [{ name: 'sample-skill', basedOn: 1 }] }
    expect(await c.answer(c.post('/api/plugins/sample/install', wanted))).toEqual([409, 'in_use', OTHER_MAKER])
    expect(await c.answer(c.send(packed(pluginFiles({ version: '1.2.0' }))))).toEqual([400, 'bad_input', OF_CORPO])
    expect(c.store.all('select version, origin from plugin')).toEqual([{ version: '1.0.0', origin: 'file' }])
    // Also while the folder is damaged.
    appendFileSync(c.shelf.at('sample/plugin.json'), ' ')
    expect(await c.entry()).toMatchObject(entry)
    c.shelf.approve()
    await c.good(c.post('/api/plugins/sample/remove', { withSkills: true }))
    await c.install()
    expect(await c.info()).toMatchObject({ origin: 'catalogue', version: '9.0.0' })
  })
})

describe('the skills of a package', () => {
  const wouldReplace = (names: string, word = 'skill') => [409, 'would_replace', `This would replace your own text of the ${word} ${names}, so nothing was installed. Say first that it may be replaced.`]

  it('replace one of the owner only when he says so, also one that is always used', async () => {
    const c = await site()
    const id = mine(c, 'sample-skill')
    c.store.write(() => setUse(c.store, id, c.manager, { on: true, use: 'always', values: {} }))
    await c.upload()
    expect((await c.entry())!.skills).toMatchObject([{ name: 'sample-skill', existing: { id, version: 1 }, changedByYou: false, will: 'change', needsYes: true }])
    const before = c.dump()
    for (const more of [{}, { replace: [] }, { replace: ['other', 'SAMPLE-SKILL'] }]) expect(await c.answer(c.tryInstall(more))).toEqual(wouldReplace('sample-skill'))
    expect(c.dump()).toEqual(before)
    // The yes is for the text that he saw.
    const seen = { ...yesTo((await c.entry())!), replace: ['sample-skill'] }
    c.store.write(() => changeSkill(c.store, id, 1, draft('sample-skill', 'Newer.')))
    for (const body of [seen, { ...seen, replace: [] }]) expect((await c.answer(c.post('/api/plugins/sample/install', body))).slice(0, 2)).toEqual([409, 'changed'])
    expect(await c.body(id)).toEqual(['sample-skill', 2, 'Newer.'])
    await c.install({ replace: ['sample-skill'] })
    expect(await c.body(id)).toEqual(['sample-skill', 3, 'Do it.'])
    expect(c.store.all('select agent_id, "on", use from agent_skill')).toEqual([{ agent_id: c.manager, on: 1, use: 'always' }])
    expect((await c.info())!.skills).toMatchObject([{ id, canRemove: false }])
  })

  it('update their own text without a question, but not what the owner wrote or had before', async () => {
    const c = await site()
    const older = mine(c, 'older', 'Same.')
    await c.upload({ skills: { older: 'Same.', one: 'x', two: 'x' } })
    expect((await c.entry())!.skills.map(s => [s.name, s.will, s.needsYes])).toEqual([['older', 'same', false], ['one', 'add', false], ['two', 'add', false]])
    await c.install()
    c.store.write(() => changeSkill(c.store, c.skill('two')!.id, 1, draft('my-two', 'Mine.')))
    // He changed "two", and the package has nothing new for it.
    await c.upload({ version: '1.1.0', skills: { older: 'Same.', one: 'y', two: 'x' } })
    expect((await c.entry())!.skills.map(s => [s.name, s.will, s.needsYes])).toEqual([['older', 'same', false], ['one', 'change', false], ['two', 'keep', false]])
    await c.install()
    expect([await c.body(c.skill('one')!.id), await c.body(c.skill('my-two')!.id)]).toEqual([['one', 2, 'y'], ['my-two', 2, 'Mine.']])
    await c.upload({ version: '1.2.0', skills: { older: 'Theirs.', one: 'z', two: 'z' } })
    expect((await c.entry())!.skills.map(s => [s.name, s.will, s.changedByYou, s.needsYes])).toEqual([['older', 'change', false, true], ['one', 'change', false, false], ['two', 'change', true, true]])
    // It says the name that he gave it, and the request has the name in the plugin.
    expect(await c.answer(c.tryInstall())).toEqual(wouldReplace('older, my-two', 'skills'))
    expect(await c.answer(c.tryInstall({ replace: ['two'] }))).toEqual(wouldReplace('older'))
    expect([(await c.info())!.version, await c.body(older), await c.body(c.skill('one')!.id)]).toEqual(['1.1.0', ['older', 1, 'Same.'], ['one', 2, 'y']])
    await c.install({ replace: ['two', 'older'] })
    expect([await c.body(older), c.skill('my-two'), await c.body(c.skill('two')!.id)]).toEqual([['older', 2, 'Theirs.'], undefined, ['two', 3, 'z']])
  })

  it('cannot change one of another plugin without a yes, and the catalogue asks as before', async () => {
    const c = await site()
    c.shelf.put({ id: 'first', skills: { shared: 'x' } })
    mine(c, 'shared')
    expect((await c.entry('first'))!.skills).toMatchObject([{ will: 'change', needsYes: false }])
    await c.install({}, 'first')
    await c.upload({ skills: { shared: 'y' } })
    expect(await c.answer(c.tryInstall())).toEqual(wouldReplace('shared'))
    await c.install({ replace: ['shared'] })
    expect(await c.body(c.skill('shared')!.id)).toEqual(['shared', 3, 'y'])
  })

  it('can be read whole before the install, next to the text of the owner', async () => {
    const c = await site()
    const own = c.store.write(() => addSkill(c.store, { ...draft('taken', 'Mine.'), files: [{ path: 'own.md', text: 'own' }] })).skillId
    const evil = '<script>alert(1)</script>'
    await c.upload({ skills: { taken: evil, fresh: 'x' }, files: { 'skills/fresh/b.md': 'a\u200bb', 'skills/fresh/a.png': Buffer.from([255, 0, 1]), 'skills/broken/SKILL.md': 'x', 'notes.md': 'not of a skill' } })
    const res = await c.b.get('/api/packages/sample/skills')
    expect([res.statusCode, res.headers['content-type'], res.headers['x-content-type-options'], res.headers['cache-control']]).toEqual([200, 'application/json; charset=utf-8', 'nosniff', 'no-store'])
    const { skills, checksum } = res.json() as PackageSkillsAnswer
    expect(checksum).toBe((await c.entry())!.checksum)
    const [taken, fresh] = [skillText('taken', evil), skillText('fresh', 'x')]
    expect(skills).toEqual([
      { name: 'fresh', description: 'How to do it.', changedByYou: false, will: 'add', needsYes: false, existing: null, files: [{ path: 'SKILL.md', size: fresh.length, text: fresh, leftOut: false }, { path: 'a.png', size: 3, text: null, leftOut: true }, { path: 'b.md', size: 5, text: 'ab', leftOut: false }] },
      { name: 'taken', description: 'How to do it.', changedByYou: false, will: 'change', needsYes: true, files: [{ path: 'SKILL.md', size: taken.length, text: taken, leftOut: false }],
        existing: { id: own, name: 'taken', version: 1, files: [{ path: 'SKILL.md', text: '---\nname: taken\ndescription: Mine.\n---\n\nMine.' }, { path: 'own.md', text: 'own' }] } },
    ])
    for (const id of ['none', 'web-search', '..%2f..']) expect((await c.b.get(`/api/packages/${id}/skills`)).statusCode).toBe(404)
    await c.install({ replace: ['taken'] })
    expect((await c.b.get('/api/packages/sample/skills')).statusCode).toBe(404)
  })
})

it('a version is older as semver says it', () => {
  // The order of semver.org, and some more.
  const order = ['0.9.9', '1.0.0-0', '1.0.0-2', '1.0.0-10', '1.0.0-99999999999999999998', '1.0.0-99999999999999999999', '1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.0.1', '1.2.0', '1.10.0', '2.0.0', '10.0.0']
  for (const [i, a] of order.entries()) for (const [j, b] of order.entries()) expect([a, b, isOlder(a, b)]).toEqual([a, b, i < j])
  expect([isOlder('1.0.0+a', '1.0.0+b'), isOlder('1.0.0+b', '1.0.0'), isOlder('1.0.0-a-b.1+x.y', '1.0.0')]).toEqual([false, false, true])
  for (const wrong of ['', '1', '1.0', 'v1.0.0', '01.0.0', '1.0.0-01', '1.0.0-', '1.0.0-a..b', '1.0.0 ', 'next one']) expect([wrong, isOlder(wrong, '1.0.0'), isOlder('1.0.0', wrong)]).toEqual([wrong, null, null])
})

it.each(['upload', 'install'])('a kill at any point of the %s leaves all or nothing', what => {
  const s = shelf()
  const dir = tempDir()
  const file = join(tempDir(), 'a.zip')
  writeFileSync(file, packed(pluginFiles({ skills: { one: 'x', two: 'x' } })))
  const worker = (kind: string, nth = 0) => spawnSync(process.execPath, [fileURLToPath(new URL('./support/package-worker.ts', import.meta.url)), dir, s.dir, file, kind, String(nth)], { encoding: 'utf8' })
  if (what === 'install') expect(worker('upload').stdout).toBe('done 200\n')
  else openDatabase(join(dir, 'corpo.db')).close()
  // Without the sign-in, which every try has anew.
  const dump = () => { const db = peek(dir); try { return [...['package', 'package_file', 'plugin', 'plugin_file', 'plugin_skill', 'skill', 'skill_version', 'skill_file', 'request'].map(t => db.all(`select * from ${t}`)), db.all(`select * from event where type like 'package.%' or type like 'plugin.%' or type like 'skill.%'`)] } finally { db.close() } }
  const before = dump()
  let kills = 0
  for (let nth = 1; ; nth++) {
    const { signal, stdout, stderr } = worker(what, nth)
    if (signal !== 'SIGKILL') { expect(stdout, stderr).toBe('done 200\n'); break }
    kills++
    expect(dump()).toEqual(before)
  }
  expect(kills).toBeGreaterThan(7)
  expect(dump()).not.toEqual(before)
})

it('a folder of layout 14 keeps its plugins as those of the catalogue', () => {
  const { dataDir } = oldFolder({ layout: 14 })
  const path = join(dataDir, 'corpo.db')
  const old = new Database(path)
  expect(old.pragma('user_version', { simple: true })).toBe(14)
  old.exec(`insert into plugin(id,version,checksum,installation,facts,allowed,installed_at) values('a','1','x','y','{}','[]',1)`)
  old.close()
  for (let start = 1; start <= 2; start++) {
    const db = openDatabase(path)
    expect([db.pragma('user_version', { simple: true }), db.pragma('integrity_check', { simple: true }), db.pragma('foreign_key_check')]).toEqual([15, 'ok', []])
    expect(db.prepare('select * from plugin').all()).toEqual([{ id: 'a', version: '1', checksum: 'x', installation: 'y', facts: '{}', allowed: '[]', installed_at: 1, person_id: null, origin: 'catalogue' }])
    expect(() => db.exec(`update plugin set origin='other'`)).toThrow(/CHECK/)
    db.close()
  }
})
