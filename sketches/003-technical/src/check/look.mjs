import { createRequire } from 'node:module'
import { resolve } from 'node:path'

// Pictures at twice the size, for the eye.
// node look.mjs <index.html> <out folder> <width>x<height>-<dark|light> <name>=<route>[@@selector>>selector] ...   (run from the build folder)
const { chromium } = createRequire(resolve(process.cwd(), 'node_modules/x.js'))('playwright-core')
const [file, out, size, ...shots] = process.argv.slice(2)
const [w, h] = size.split('-')[0].split('x').map(Number)
const browser = await chromium.launch({ channel: 'chrome' })
for (const s of shots) {
  const [name, rest] = s.split(/=(.*)/)
  const [route, ...acts] = rest.split(/@@|>>/)
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: w < 500 })
  page.on('pageerror', e => console.log('PAGE ERROR', e.message))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text()))
  page.on('request', r => !/^(?:file|data|blob|about):/.test(r.url()) && console.log('NETWORK', r.url()))
  await page.goto(`file://${resolve(file)}#${route}`)
  await page.evaluate(d => document.documentElement.classList.toggle('dark', d), size.endsWith('dark'))
  await page.waitForTimeout(700)
  for (const a of acts) {
    if (a.startsWith('scroll:')) {
      const [, sel, f] = a.split(':')
      await page.locator(sel).last().evaluate((e, y) => e.scrollTop = y * e.scrollHeight, Number(f))
    }
    else { await page.locator(a).first().click() }
    await page.waitForTimeout(250)
  }
  await page.waitForTimeout(500)
  await page.screenshot({ path: resolve(out, `${name}.png`) })
  const facts = await page.evaluate(() => {
    const seen = [...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && !e.closest('[inert],.sr-only,svg'))
    const tiny = seen.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && Number.parseFloat(getComputedStyle(e).fontSize) < 12).map(e => e.textContent.trim().slice(0, 20))
    const small = innerWidth < 500 ? [...document.querySelectorAll('button,a,input,textarea')].filter(e => e.checkVisibility() && !e.closest('[inert]')).filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 43.5 || r.width < 43.5) }).map(e => `${(e.ariaLabel || e.textContent).trim().slice(0, 24)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`) : []
    const off = seen.filter(e => !e.closest('[role=region]')).filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 }).map(e => e.className.toString().slice(0, 40))
    return { sideways: document.documentElement.scrollWidth - innerWidth, off, tiny, small }
  })
  console.log(name, JSON.stringify(facts))
  await page.close()
}
await browser.close()
