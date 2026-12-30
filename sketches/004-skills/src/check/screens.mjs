// Every screen of both designs, four widths, both themes. node screens.mjs [folder for pictures]
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from '../../../../web/node_modules/@playwright/test/index.mjs'

const url = `file://${resolve(import.meta.dirname, '../../index.html')}`
const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
export const screens = ['list', 'empty', 'skill', 'edit', 'new', 'choose', 'import', 'agent', 'hire', 'thread', 'none', 'problem', 'unused', 'remove']
const browser = await chromium.launch({ channel: 'chrome' })
let [seen, bad] = [0, 0]
for (const width of [1440, 1280, 700, 390]) for (const theme of ['dark', 'light']) {
  const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } })
  const wrong = []
  page.on('pageerror', e => wrong.push(`error ${e.message}`))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && wrong.push(`console ${m.text()}`))
  page.on('request', r => !/^(file|data|blob|about):/.test(r.url()) && wrong.push(`request ${r.url()}`))
  // On a phone and a tablet the agents of design B are a step of their own.
  for (const design of ['a', 'b']) for (const screen of design === 'a' ? [...screens, 'company'] : [...screens, 'company', 'skills/tone-of-voice/agents', 'skills/link-check']) {
    await page.goto('about:blank')
    const at = `#/${design}/${screen}${theme === 'light' ? '?theme=light' : ''}`
    await page.goto(url + at)
    await page.waitForTimeout(350)
    const found = await page.evaluate(({ at, named, theme }) => {
      const out = []
      if (location.hash !== at) out.push(`address ${location.hash}`)
      if (document.querySelector('[data-screen]').value !== named) out.push('the bar does not say where it is')
      if (document.documentElement.classList.contains('dark') !== (theme === 'dark')) out.push('theme')
      if (document.querySelector('[data-loading]')) out.push('still loading')
      const shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways')
      for (const e of document.querySelectorAll('[data-app] *, [role=dialog] *')) {
        const s = getComputedStyle(e)
        if (['auto', 'scroll'].includes(s.overflowX) && e.scrollWidth > e.clientWidth + 1 && !e.closest('[aria-label="Recent runs"]') && shown(e)) out.push(`scrolls sideways: ${e.tagName}.${e.className.slice?.(0, 60)}`)
        const r = e.getBoundingClientRect()
        if (shown(e) && r.width > 1 && (r.right > innerWidth + 1 || r.left < -1) && !e.closest('[aria-label="Recent runs"]') && !e.closest('svg') && s.position !== 'absolute') out.push(`past the edge: ${e.tagName} ${e.textContent.trim().slice(0, 30)}`)
      }
      if (innerWidth < 768) for (const e of document.querySelectorAll('button, a[href], select, input, textarea')) {
        const r = e.getBoundingClientRect()
        if (shown(e) && r.width > 1 && (r.height < 43.5) && !e.disabled) out.push(`small: ${Math.round(r.width)}x${Math.round(r.height)} ${(e.ariaLabel || e.textContent).trim().slice(0, 40)}`)
      }
      return [...new Set(out)]
    }, { at, named: screens.includes(screen) ? screen : '', theme })
    seen++
    for (const f of [...found, ...wrong.splice(0)]) { bad++; console.log(`${width} ${theme} ${design}/${screen}: ${f}`) }
    if (shots) await page.screenshot({ path: join(shots, `${design}-${screen.replaceAll('/', '-')}-${width}-${theme}.png`) })
  }
  await page.close()
}
await browser.close()
console.log(`${seen} screens looked at, ${bad} problems`)
process.exit(bad ? 1 : 0)
