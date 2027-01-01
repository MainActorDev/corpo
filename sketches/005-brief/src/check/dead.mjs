// Uses every control of every screen once, and says which ones do nothing. node dead.mjs [width] [only these screens, with commas]
import { resolve } from 'node:path'
import { chromium } from '../../../../web/node_modules/@playwright/test/index.mjs'

const url = `file://${resolve(import.meta.dirname, '../../index.html')}`
const width = Number(process.argv[2] ?? 1440)
const only = process.argv[3]?.split(',')
const browser = await chromium.launch({ channel: 'chrome' })
const start = await browser.newPage()
await start.goto(url)
const screens = only ?? [...await start.locator('[data-screen] option:not([disabled])').evaluateAll(all => all.map(o => o.value)), 'needs?scene=paused', 'projects/shop?scene=usual', 'plugins']
await start.close()
const jobs = ['a', 'b'].flatMap(d => screens.map(s => `${d}/${s}`))
let [used, dead, errors] = [0, 0, 0]
const all = 'button, a[href], select, input, textarea, [role=button]'
const state = page => page.evaluate(() => {
  const values = [...document.querySelectorAll('input, select, textarea')].map(e => e.value).join('|')
  const tops = [...document.querySelectorAll('*')].filter(e => e.scrollTop).map(e => e.scrollTop).join()
  return location.hash + document.body.innerHTML.replace(/data-v-\w+/g, '') + values + tops + document.activeElement?.outerHTML.slice(0, 200)
})
async function work() {
  const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Asia/Jakarta' })
  // The links of the stories open a tab. Nothing may leave this machine.
  await context.route(/^https?:/, r => r.abort())
  const page = await context.newPage()
  let [now, tabs] = ['', 0]
  context.on('page', p => { tabs++; void p.close().catch(() => {}) })
  page.on('pageerror', e => { errors++; console.log(`${now}: error ${e.message}`) })
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) { errors++; console.log(`${now}: ${m.text()}`) } })
  page.on('request', r => { if (!/^(file|data|blob|about):/.test(r.url())) { errors++; console.log(`${now}: request ${r.url()}`) } })
  const open = async at => {
    await page.goto('about:blank')
    await page.goto(`${url}#/${at}`)
    await page.waitForTimeout(220)
    // In a dialog only the dialog can be used.
    const root = await page.locator('[role=dialog]').count() ? page.locator('[role=dialog]') : page.locator('[data-app]')
    return root.locator(all).locator('visible=true')
  }
  for (let at = jobs.shift(); at; at = jobs.shift()) {
    const count = await (await open(at)).count()
    for (let i = 0; i < count; i++) {
      const el = (await open(at)).nth(i)
      const about = await el.evaluate(e => ({ tag: e.tagName, type: e.type, name: (e.ariaLabel || e.textContent || e.placeholder || '').trim().slice(0, 50), off: e.disabled || e.ariaDisabled === 'true', here: e.ariaCurrent !== null || e.closest('[role=group]:not([data-marks], [aria-label=Days])') && e.ariaPressed === 'true' || e.closest('[aria-hidden=true],[inert]') !== null, one: e.tagName === 'SELECT' && e.options.length < 2 }))
      now = `${at} ${about.tag} "${about.name}"`
      if (about.off || about.here || about.one) continue
      // This form opens with its error shown and its field in focus, so the same click again changes nothing.
      if (at.endsWith('/schedule-wrong') && about.name === 'Save') continue
      const before = await state(page)
      const had = tabs
      try {
        if (about.tag === 'SELECT') await el.selectOption({ index: await el.evaluate(e => e.selectedIndex === 0 ? 1 : 0) }, { timeout: 2000 })
        else if (['INPUT', 'TEXTAREA'].includes(about.tag)) await el.fill(about.type === 'time' ? '07:15' : '7', { timeout: 2000 })
        else await el.click({ timeout: 2000 })
      } catch (e) { dead++; console.log(`${now}: cannot be used, ${e.message.split('\n')[0]}`); continue }
      await page.waitForTimeout(120)
      used++
      if (await state(page) === before && tabs === had) { dead++; console.log(`${now}: does nothing`) }
    }
  }
  await page.close()
}
await Promise.all(Array.from({ length: 8 }, work))
await browser.close()
console.log(`${width}: ${used} controls used, ${dead} dead, ${errors} errors`)
process.exit(dead + errors ? 1 : 0)
