// Every screen of both designs, four widths, both themes. node screens.mjs [folder for pictures] [only these screens, with commas]
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from '../../../../web/node_modules/@playwright/test/index.mjs'

const url = `file://${resolve(import.meta.dirname, '../../index.html')}`
const [shots, only] = process.argv.slice(2)
if (shots) mkdirSync(shots, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
const first = await browser.newPage()
await first.goto(url)
const named = await first.locator('[data-screen] option:not([disabled])').evaluateAll(all => all.map(o => o.value))
await first.close()
/** Pages of the app around the new ones, and both places that only one design has. */
const more = ['needs?scene=paused', 'projects/news', 'projects/shop', 'projects/news/news-2027-01-02', 'company/news-editor', 'plugins?scene=new', 'plugins/morning-brief?scene=new', 'plugins/news-feeds', 'company/skills/morning-brief']
const own = { a: ['projects/news/schedules/new', 'projects/shop/schedules/new?from=morning-brief&scene=installed', '?brief=nothing', 'projects/news/schedules/nothing'], b: ['projects/news?schedule=new', 'projects/shop?schedule=new&from=morning-brief&scene=installed', 'briefs/nothing', 'projects/news?schedule=nothing'] }
const jobs = [1440, 1280, 768, 390].flatMap(width => ['dark', 'light'].flatMap(theme => ['a', 'b'].map(design => ({ width, theme, design }))))
let [seen, bad] = [0, 0]
async function work() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { width, theme, design } = job
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, timezoneId: 'Asia/Jakarta' })
    const wrong = []
    page.on('pageerror', e => wrong.push(`error ${e.message}`))
    page.on('console', m => ['error', 'warning'].includes(m.type()) && wrong.push(`console ${m.text()}`))
    page.on('request', r => !/^(file|data|blob|about):/.test(r.url()) && wrong.push(`request ${r.url()}`))
    for (const screen of only ? only.split(',') : [...named, ...more, ...own[design]]) {
      await page.goto('about:blank')
      const at = `#/${design}/${screen}${theme === 'light' ? `${screen.includes('?') ? '&' : '?'}theme=light` : ''}`
      await page.goto(url + at)
      await page.waitForTimeout(450)
      const found = await page.evaluate(({ at, name, theme, longest }) => {
        const out = []
        if (name && location.hash !== at) out.push(`address ${location.hash}`)
        if (name && document.querySelector('[data-screen]').value !== name) out.push('the bar does not say where it is')
        if (document.documentElement.classList.contains('dark') !== (theme === 'dark')) out.push('theme')
        if (document.querySelector('[data-loading]')) out.push('still loading')
        if (/undefined|NaN|\[object|Invalid Date/.test(document.querySelector('[data-app]').innerText)) out.push('a broken value in the text')
        const shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
        const text = e => `${e.tagName} ${e.textContent.trim().slice(0, 40)}`
        if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways')
        for (const e of document.querySelectorAll('[data-app] *, [role=dialog] *')) {
          // Words for a screen reader are wider than the mark that holds them.
          if (!shown(e) || e.closest('svg, [aria-label="Recent runs"], .sr-only, select') || e.querySelector('.sr-only') && e.clientWidth < 30) continue
          const s = getComputedStyle(e)
          const r = e.getBoundingClientRect()
          if (r.width <= 1) continue
          const wide = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && !['INPUT', 'TEXTAREA'].includes(e.tagName)
          if (wide && ['auto', 'scroll'].includes(s.overflowX)) out.push(`scrolls sideways: ${e.className.slice?.(0, 60)}`)
          // Names and lines about a thing are cut on purpose where the design says so, with "truncate" or "line-clamp".
          const meant = e.closest('.truncate, [class*=line-clamp]')
          if (wide && !meant && s.display !== 'inline') out.push(`text cut or over its box: ${text(e)}`)
          if (meant === e && !longest && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) && e.closest('[data-brief], [data-short-brief], [data-today], [data-schedule], [data-older-list], [data-todo]')) out.push(`a usual text does not fit: ${text(e)}`)
          if (!meant && (r.right > innerWidth + 1 || r.left < -1) && s.position !== 'absolute') out.push(`past the edge: ${text(e)}`)
        }
        if (innerWidth < 768) for (const e of document.querySelectorAll('[data-app] :is(button, a[href], select, input, textarea)')) {
          const r = e.getBoundingClientRect()
          // The title of a story is a line of text, and its link is as high as its lines.
          if (shown(e) && r.width > 1 && r.height < 43.5 && !e.disabled && !e.matches('[data-source]')) out.push(`small: ${Math.round(r.width)}x${Math.round(r.height)} ${(e.ariaLabel || e.textContent).trim().slice(0, 40)}`)
        }
        return [...new Set(out)]
      }, { at, name: named.includes(screen) ? screen : '', theme, longest: screen.includes('longest') })
      seen++
      for (const f of [...found, ...wrong.splice(0)]) { bad++; console.log(`${width} ${theme} ${design}/${screen}: ${f}`) }
      if (shots) await page.screenshot({ path: join(shots, `${design}-${screen.replaceAll(/[/?&=]/g, '-')}-${width}-${theme}.png`) })
    }
    await page.close()
  }
}
await Promise.all(Array.from({ length: 4 }, work))
await browser.close()
console.log(`${seen} screens looked at, ${bad} problems`)
process.exit(bad ? 1 : 0)
