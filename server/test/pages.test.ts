// The second address, and the check that helps the Designer. What a browser makes of a hostile page is in web/e2e/pages.test.ts.
import { afterEach, describe, expect, it } from 'vitest'
import { demoPage } from '../demo/camera.ts'
import type { PageLinkAnswer } from '../src/api-types.ts'
import { readConfig } from '../src/config.ts'
import { buildPages, LINK_MS, pageLinks } from '../src/pages/address.ts'
import { pageProblems } from '../src/pages/check.ts'
import { openSite, ORIGIN, PAGES, signedIn } from './support/web.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
})

/** Two directions and one other file, saved as an agent would. */
async function site() {
  const clock = { now: Date.now() }
  const links = pageLinks(PAGES, () => clock.now)
  const s = await openSite({ links })
  open.add(s)
  const { store } = s.engine
  const projectId = s.engine.createProject('p')
  const agentId = s.engine.createAgent({ name: 'Designer', prompt: 'x', model: 'x', maxOutputTokens: 100 })
  const { a } = s.engine.createTasks(projectId, [{ key: 'a', agentId, title: 'T', instructions: 'x' }])
  const { openFileStore } = await import('../src/files.ts')
  const disk = openFileStore(`${s.dir}/files`, Date.now)
  const put = (id: string, path: string, letter?: string) => store.write(() => {
    const content = Buffer.from(`<h1>${id}</h1>`)
    store.run('insert into file(id,project_id,path) values(?,?,?)', `f-${id}`, projectId, path)
    store.run(`insert into file_version(id,file_id,version,sha256,size,task_id,run_id,created_at) values(?,?,1,?,?,?,(select id from run limit 1),1)`, id, `f-${id}`, disk.put(content), content.length, a!.taskId)
    if (letter) store.run('insert into direction(file_version_id,task_id,letter,name,line) values(?,?,?,?,?)', id, a!.taskId, letter, 'n', 'l')
  })
  put('one', 'design/direction-a.html', 'A')
  put('two', 'design/direction-b.html', 'B')
  put('other', 'docs/page.html')
  const pages = buildPages({ config: s.config, engine: s.engine, links })
  open.add(pages)
  const b = await signedIn(s)
  return {
    ...s, b, pages, clock,
    link: async (id: string) => (await b.get(`/api/pages/${id}`)).json() as PageLinkAnswer,
    load: (url: string, headers: Record<string, string> = {}) => pages.inject({ url: url.replace(PAGES, ''), headers: { host: '127.0.0.1:4181', ...headers } }),
  }
}

describe('the address of the pages', () => {
  it('shows a direction with a signed link, and with headers that allow nothing', async () => {
    const s = await site()
    const { url, until } = await s.link('one')
    expect([url.startsWith(`${PAGES}/page/one?until=${until}&sign=`), until]).toEqual([true, s.clock.now + LINK_MS])
    const res = await s.load(url, { cookie: s.b.cookie })
    expect([res.statusCode, res.body]).toEqual([200, '<h1>one</h1><iframe hidden></iframe>'])
    expect(res.headers).toMatchObject({
      'content-type': 'text/html; charset=utf-8', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store',
      'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors ${ORIGIN}; sandbox`,
    })
    expect(res.headers['set-cookie']).toBeUndefined()
  })

  it('refuses every other link', async () => {
    const s = await site()
    const { url } = await s.link('one')
    const status = async (u: string) => (await s.load(u)).statusCode
    expect(await Promise.all([
      status('/page/one'), status(url.replace('/one', '/two')), status(url.replace('/one', '/other')), status(url.replace(/until=(\d+)/, (_, n: string) => `until=${Number(n) + 1}`)),
      status(url.replace(/sign=./, m => m === 'sign=A' ? 'sign=B' : 'sign=A')), status(url.replace(/&sign=.*/, '')), status(`${url}&sign=x`), status(url.replace(/sign=.*/, 'sign=')),
    ])).toEqual([403, 403, 403, 403, 403, 403, 403, 403])
    const without = await s.load('/page/one')
    expect([without.headers['content-security-policy']?.toString().includes('sandbox'), without.headers['content-type']]).toEqual([true, 'text/plain; charset=utf-8'])
    s.clock.now += LINK_MS - 1
    expect(await status(url)).toBe(200)
    s.clock.now += 1
    expect(await status(url)).toBe(403)
    expect((await s.load(url, { host: '127.0.0.1:4180' })).statusCode).toBe(421)
    // A link of another start of the server.
    expect(await status(pageLinks(PAGES).make('one').url)).toBe(403)
    expect(await status('/api/projects')).toBe(404)
  })

  it('gives links only to somebody who is signed in, and only for a direction', async () => {
    const s = await site()
    expect((await s.app.inject({ url: '/api/pages/one', headers: { host: '127.0.0.1:4180' } })).statusCode).toBe(401)
    expect([(await s.b.get('/api/pages/other')).statusCode, (await s.b.get('/api/pages/nothing')).statusCode]).toEqual([404, 404])
    // Every file, a direction too, stays a download at the address of the app.
    const file = await s.b.get('/api/files/one')
    expect([file.headers['content-type'], file.headers['content-disposition']]).toEqual(['text/plain; charset=utf-8', "attachment; filename*=UTF-8''direction-a.html"])
  })

  it('has the only two paths that the app may show in a frame', async () => {
    const s = await site()
    const policy = String((await s.b.get('/api/me')).headers['content-security-policy'])
    expect(policy).toBe(`default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src ${PAGES}/page/ ${PAGES}/plugin/; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`)
  })

  it('is one port higher until something else is set, and never the address of the app', () => {
    expect(readConfig({}).pages).toEqual({ origin: 'http://127.0.0.1:4181', port: 4181 })
    expect(readConfig({ PORT: '5000' }).pages).toEqual({ origin: 'http://127.0.0.1:5001', port: 5001 })
    expect(readConfig({ CORPO_ORIGIN: 'https://corpo.example', CORPO_PAGES_ORIGIN: 'https://pages.corpo.example', CORPO_PAGES_PORT: '9000' }).pages).toEqual({ origin: 'https://pages.corpo.example', port: 9000 })
    expect(() => readConfig({ CORPO_PAGES_ORIGIN: 'http://127.0.0.1:4180' })).toThrow('another address')
    expect(() => readConfig({ CORPO_PAGES_PORT: '4180' })).toThrow('not the port of the app')
    expect(() => readConfig({ CORPO_PAGES_ORIGIN: 'http://pages.example' })).toThrow('CORPO_PAGES_ORIGIN must start with https://')
  })
})

describe('the check of a page', () => {
  const page = (inside: string) => `<!doctype html><html><head><title>x</title></head><body><h1>x</h1>${inside}</body></html>`

  it.each([
    ['the pages of the demo', demoPage('A')], ['the other one', demoPage('B')],
    ['links to parts, pictures inside, svg', page('<a href="#x">x</a><img alt="" src="data:image/png;base64,AA=="><svg><defs><linearGradient id="g"/></defs><use href="#g"/><rect fill="url(#g)"/></svg>')],
    ['styles with fonts and pictures inside', page('<style>@media (width<700px){a{background:url("data:image/svg+xml,<svg/>")}} q::before{content:"\\201C"}</style><p style="background: url( #x )">x</p>')],
    ['words about code', page('<p title="onclick=1 url(http://x)">Use &lt;script&gt; and url(http://x) @import</p><!-- <script> -->')],
    ['a button and a field', page('<label for="m">Mail</label><input id="m" type="email" placeholder="a@b.example"><button type="button">Go</button>')],
  ])('lets %s pass', (_name, html) => { expect(pageProblems(html)).toEqual([]) })

  it.each([
    ['a script', '<script>1</script>', 'take out <script>'], ['a script in capitals', '<SCRIPT src=x>', 'take out <script>'], ['a script behind a slash', '<br/><script/x>', 'take out <script>'],
    ['an event', '<p onclick="x()">', '<p onclick>'], ['an event without a space', '<img alt="x"onerror=x>', '<img onerror>'], ['an event behind a slash', '<svg/onload=x>', '<svg onload>'],
    ['a frame', '<iframe srcdoc="x">', '<iframe>'], ['an object', '<object data="x">', '<object>'], ['a form', '<form action="/x">', '<form>'], ['a button that sends', '<button formaction="/x">', '<button formaction>'],
    ['a base', '<base href="/">', '<base>'], ['a refresh', '<meta http-equiv=" Refresh" content="0;url=/">', 'http-equiv="refresh"'], ['an outside style', '<link rel=stylesheet href=x>', '<link>'],
    ['an outside picture', '<img src="https://x.example/a.png">', '<img src>'], ['a picture by name', '<img src=a.png>', '<img src>'], ['a set of pictures', '<img srcset="data:image/png,x 1x, https://x.example 2x">', '<img srcset>'],
    ['a link outside', '<a href="https://x.example">', '<a href>'], ['a script as a link', '<a href="java&#115;cript:x()">', '<a href>'], ['another page', '<a href="/about">', '<a href>'], ['a link in svg', '<svg><a xlink:href="//x.example">', '<a xlink:href>'],
    ['a style that loads', '<style>a{background:url(https://x.example)}</style>', '<style>: url()'], ['an import', '<style>@import "x.css";</style>', '@import'], ['a hidden url', '<style>a{background:\\75 rl(//x.example)}</style>', 'url()'],
    ['an image-set', '<style>a{background:image-set("//x.example/a.png" 1x)}</style>', 'image-set()'], ['a style attribute', '<p style="background:url(&quot;//x.example&quot;)">', '<p style>'], ['a fill from outside', '<rect fill="url(//x.example#a)">', '<rect fill>'],
    ['an animated link', '<svg><a><animate attributeName="href" to="//x.example"/></a></svg>', '<animate attributename>'],
    ['a script behind a closed comment', '<!--><script>1</script>-->', '<script>'], ['a script after a style', '<style>a{}</style ><script>', '<script>'], ['a video', '<video src="//x" poster="//y">', '<video src>'],
  ])('names %s', (_name, inside, words) => { expect(pageProblems(page(inside)).join('\n')).toContain(words) })

  it('needs a page, and stops at twelve problems', () => {
    expect(pageProblems('Here is the page')).toEqual(['this is not a whole HTML page'])
    expect(pageProblems(page(Array.from({ length: 50 }, (_, i) => `<p on${i}=x>`).join('')))).toHaveLength(12)
  })

  // Twice the text must take about twice the time. The bound is far above what one pass needs and far below its square.
  it.each([
    ['open tags', '<'], ['tag starts', '<a '], ['names', 'a='], ['quotes', '<a b="'], ['comments', '<!--'], ['odd comments', '<!--->'], ['styles', '<style>'], ['closed styles', '<style></style>'], ['style ends', '</style'],
    ['url', '<style>url('], ['many url', 'url('], ['spaces', ' '], ['backslashes', '\\'], ['entities', '&#'], ['named entities', '&a'], ['attributes', '<p a a a a style="\\75 rl(#" x=y>'], ['slashes', '</'], ['equals', '<a ='],
  ])('reads 1 MB of %s in one go', (_name, part) => {
    for (const start of ['', '<style>', '<p style="', '<p x=', '<!--']) {
      const html = (start + part.repeat(1_000_000)).slice(0, 1_000_000)
      const began = performance.now()
      pageProblems(html)
      expect(performance.now() - began, start).toBeLessThan(5000)
    }
  })
})
