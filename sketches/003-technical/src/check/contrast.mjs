import { createRequire } from 'node:module'
import { resolve } from 'node:path'

// node contrast.mjs <index.html>   Contrast of all visible text by calculation, every route, both themes. Exits 1 below 4.5:1.
// Left out: text inside the drawn pages of the Designer (they are pictures of another product) and disabled controls.
const { chromium } = createRequire(resolve(process.cwd(), 'node_modules/x.js'))('playwright-core')
const url = `file://${resolve(process.argv[2])}`
const p = '/projects/landing'
const threads = ['design', 'examples', 'brief', 'form', 'post', 'page', 'compare', 'faq', 'speed', 'headlines', 'sections', 'logo', 'audience']
const routes = ['/signin', '/setup', '/setup?step=2', '/setup?step=3', '/setup?step=4', '/home', '/needs', '/more', '/projects', '/projects/new', '/projects/docs', p, ...threads.map(t => `${p}/${t}`), `${p}/compare?doc=comparison`, `${p}/decide`, `${p}/board`, `${p}/files`, ...['comparison', 'faq', 'speed', 'headlines', 'sections', 'logo', 'audience'].map(d => `${p}/files?doc=${d}`),
  '/company', '/company/hire', ...['researcher', 'pm', 'designer', 'engineer', 'writer'].map(a => `/company/${a}`), '/plugins', '/plugins/video-cutter', '/plugins/page-analytics', '/activity', '/settings', ...['profile', 'company', 'models', 'limits', 'notifications', 'secrets', 'appearance', 'server'].map(s => `/settings/${s}`)]
const browser = await chromium.launch({ channel: 'chrome' })
let bad = 0
let seen = 0
let lowest = 99
for (const [width, height] of [[1440, 900], [390, 844]]) {
  for (const dark of [true, false]) {
    const page = await browser.newPage({ viewport: { width, height } })
    page.on('pageerror', e => (bad++, console.log('PAGE ERROR', e.message)))
    for (const route of routes) {
      await page.goto('about:blank')
      await page.goto(`${url}#${route}`)
      await page.evaluate(d => document.documentElement.classList.toggle('dark', d), dark)
      // Open every step, so that code, diffs, terminals and errors are measured too.
      if (/landing\/\w+$/.test(route) && !/board|files|decide/.test(route))
        await page.evaluate(() => document.querySelectorAll('[data-step] > button[data-state=closed]').forEach(b => b.click()))
      if (route === '/activity')
        await page.evaluate(() => document.querySelector('[data-event=fail]')?.click())
      await page.waitForTimeout(650)
      const r = await page.evaluate(() => {
        const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
        const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const [r, g, b] = cv.getImageData(0, 0, 1, 1).data; const m = c.match(/[\d.]+/g); const a = /rgba|\//.test(c) ? Number(m.at(-1)) : c === 'transparent' ? 0 : 1; return a === 0 ? [0, 0, 0, 0] : a === 1 ? [r, g, b, 1] : [...m.slice(0, 3).map(v => Number(v) * (c.startsWith('color(') ? 255 : 1)), a] }
        const over = (t, b) => [0, 1, 2].map(i => t[i] * t[3] + b[i] * (1 - t[3]))
        const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
        const out = []
        let n = 0
        let low = 99
        for (const e of document.querySelectorAll('body *')) {
          if (![...e.childNodes].some(c => c.nodeType === 3 && c.data.trim()) || !e.checkVisibility() || e.closest('.sr-only, svg, [inert], :disabled, script, style'))
            continue
          const chain = []
          for (let x = e; x; x = x.parentElement) chain.push(x)
          let bg = [255, 255, 255]
          let alpha = 1
          for (const x of chain.reverse()) { const s = getComputedStyle(x); bg = over(rgba(s.backgroundColor), bg); alpha *= Number(s.opacity) }
          const fg = rgba(getComputedStyle(e).color)
          const c = ratio(over([...fg.slice(0, 3), fg[3] * alpha], bg), bg)
          n++
          low = Math.min(low, c)
          if (c < 4.5) out.push(`${c.toFixed(2)} "${e.textContent.trim().slice(0, 30)}" ${e.className.toString().slice(0, 60)}`)
        }
        return { n, low, out: [...new Set(out)] }
      })
      seen += r.n
      lowest = Math.min(lowest, r.low)
      if (r.out.length) { bad += r.out.length; console.log(width, dark ? 'dark' : 'light', route, r.out.slice(0, 6).join(' | ')) }
    }
    await page.close()
  }
}
await browser.close()
console.log(`${routes.length} routes, ${seen} texts, lowest ${lowest.toFixed(2)}, below 4.5: ${bad}`)
process.exit(bad ? 1 : 0)
