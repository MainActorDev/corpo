// The page camera. It takes pictures of the pages that appear in one folder and puts them in another. It has no network,
// runs no scripts, and knows nothing about Corpo. Each file appears by rename, so nobody reads half a file.
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Browser } from 'playwright-core'
import { ALIVE_MS, PAGE_MS, pictureOf, VIEWS, type Report, type View } from './pages.ts'

const IN = process.env.CAMERA_IN || '/camera/in'
const OUT = process.env.CAMERA_OUT || '/camera/out'
const NAME = /^[\w-]{1,100}\.html$/
/** An address that does not exist. The page is given out here, and every other request ends here. */
const PAGE = 'http://page.invalid/'
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'"

const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

function put(name: string, content: string | Buffer): void {
  const temp = join(OUT, `.${name}.tmp`)
  writeFileSync(temp, content)
  renameSync(temp, join(OUT, name))
}

async function picture(browser: Browser, html: Buffer, view: View): Promise<{ png: Buffer; height: number }> {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: VIEWS[view].width, height: VIEWS[view].least }, serviceWorkers: 'block', acceptDownloads: false, reducedMotion: 'reduce' })
  try {
    await context.route('**/*', route => route.request().url() === PAGE && route.request().isNavigationRequest()
      ? route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': POLICY }, body: html }) : route.abort())
    const page = await context.newPage()
    await page.goto(PAGE, { waitUntil: 'load' })
    const devtools = await context.newCDPSession(page)
    const { cssContentSize } = await devtools.send('Page.getLayoutMetrics')
    const { scale, pageHeight, width, height } = pictureOf(view, cssContentSize.height)
    // The clip is a touch wider than the scale says, so that the picture has whole pixels.
    const { data } = await devtools.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: width / scale, height: height / scale, scale },
    })
    return { png: Buffer.from(data, 'base64'), height: pageHeight }
  } finally { await context.close() }
}

async function work(browser: Browser, id: string): Promise<Report> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('slow')), PAGE_MS) })
  try {
    const html = readFileSync(join(IN, `${id}.html`))
    const take = async () => {
      const heights = { laptop: 0, phone: 0 }
      for (const view of ['laptop', 'phone'] as const) {
        const { png, height } = await picture(browser, html, view)
        put(`${id}-${view}.png`, png)
        heights[view] = height
      }
      return heights
    }
    const taking = take()
    taking.catch(() => {})
    return { ok: true, heights: await Promise.race([taking, late]) }
  } catch (e) {
    return { ok: false, why: e instanceof Error && e.message === 'slow' ? 'slow' : 'broken' }
  } finally { clearTimeout(timer) }
}

/** Only with the sandbox of Chromium. Where the machine does not allow it, the camera says so and shows no sign of life. */
async function open(): Promise<Browser> {
  for (;;) {
    try { return await chromium.launch({ chromiumSandbox: process.env.CAMERA_NO_SANDBOX !== '1' }) } catch (e) {
      const why = e instanceof Error ? e.message : ''
      console.error(/sandbox|namespace|zygote/i.test(why) ? 'Chromium could not build its sandbox here. See "Page camera" in the README.' : 'Chromium did not start.')
      console.error(why.split('\n').filter(l => /FATAL|ERROR/.test(l)).slice(0, 3).join('\n'))
      await wait(30_000)
    }
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0))
let browser = await open()
let beats = 0
const start = Date.now()
const beat = () => { try { put('alive', `${start}-${beats++}`) } catch { console.error('The folder for the pictures cannot be written.') } }
beat()
setInterval(beat, ALIVE_MS)
console.log('The page camera runs.')

for (;;) {
  let ids: string[] = []
  try { ids = readdirSync(IN).filter(n => NAME.test(n)).sort().map(n => n.slice(0, -5)) } catch { console.error('The folder with the pages cannot be read.') }
  // Pictures of a page that the app took away are of no use to anybody.
  try { for (const n of readdirSync(OUT)) if (n.endsWith('.json') && !ids.includes(n.slice(0, -5))) for (const f of [n, n.replace('.json', '-laptop.png'), n.replace('.json', '-phone.png')]) rmSync(join(OUT, f), { force: true }) } catch { /* the next round tries again */ }
  const next = ids.find(id => !existsSync(join(OUT, `${id}.json`)))
  if (!next) { await wait(300); continue }
  if (!browser.isConnected()) browser = await open()
  const report = await work(browser, next)
  // A page that hangs or breaks the browser must not harm the next one.
  if (!report.ok) { await Promise.race([browser.close().catch(() => {}), wait(3000)]); browser = await open() }
  try { put(`${next}.json`, JSON.stringify(report)) } catch { await wait(1000) }
}
