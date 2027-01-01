// Every state of both designs, four widths, both themes, and where each link leads. node screens.mjs [folder for pictures]
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { all, browser, newPage, open, states } from './open.mjs'

const shots = process.argv[2]
if (shots) mkdirSync(shots, { recursive: true })
let [seen, links, bad] = [0, 0, 0]
const fail = text => { bad++; console.log(text) }

const jobs = [1440, 1280, 768, 390].flatMap(width => ['dark', 'light'].flatMap(theme => ['a', 'b'].map(design => ({ width, theme, design }))))
await all(jobs, async ({ width, theme, design }) => {
  let at = ''
  const page = await newPage(width, text => fail(`${width} ${theme} ${at}: ${text}`))
  for (const state of states) {
    at = `${design}/${state}${theme === 'light' ? '?theme=light' : ''}`
    await open(page, at)
    const found = await page.evaluate(({ at, state, theme, design }) => {
      const out = []
      if (location.hash !== `#/${at}`) out.push(`address ${location.hash}`)
      if (document.querySelector('[data-screen]').value !== state) out.push('the bar does not say where it is')
      if (document.documentElement.classList.contains('dark') !== (theme === 'dark')) out.push('theme')
      if (!document.querySelector('[data-home]')) return [...out, 'no dashboard']
      if (/undefined|NaN|\[object|Invalid Date|null/.test(document.querySelector('[data-app]').innerText)) out.push('a broken value in the text')
      const shown = e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
      const text = e => `${e.tagName} ${e.textContent.trim().slice(0, 40)}`
      const box = e => e.getBoundingClientRect()
      if (document.documentElement.scrollWidth > innerWidth) out.push('page scrolls sideways')
      for (const e of document.querySelectorAll('[data-app] *')) {
        // Words for a screen reader are wider than the mark that holds them.
        if (!shown(e) || e.closest('svg, .sr-only') || box(e).width <= 1 || e.querySelector('.sr-only') && e.clientWidth < 30) continue
        const s = getComputedStyle(e)
        const wide = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0
        if (wide && ['auto', 'scroll'].includes(s.overflowX)) out.push(`scrolls sideways: ${text(e)}`)
        // Names are cut on purpose where the design says so. Only the longest ones may really be cut, and file names.
        const meant = e.closest('.truncate, .name, [class*=line-clamp]')
        if (wide && !meant && s.display !== 'inline') out.push(`text cut or over its box: ${text(e)}`)
        if (meant === e && state !== 'longest' && e.closest('[data-home]') && !e.closest('.data') && (wide || e.scrollHeight > e.clientHeight + 2)) out.push(`a usual text does not fit: ${text(e)} (${e.clientWidth} of ${e.scrollWidth})`)
        if (!meant && (box(e).right > innerWidth + 1 || box(e).left < -1)) out.push(`past the edge: ${text(e)}`)
      }
      // No card stands in a card, and no card is empty.
      for (const c of document.querySelectorAll('[data-home] [data-card]')) {
        if (c.parentElement.closest('[data-card]')) out.push(`a card in a card: ${c.dataset.card}`)
        if (box(c).height < 36) out.push(`an empty card: ${c.dataset.card}`)
      }
      if (innerWidth < 768) for (const e of document.querySelectorAll('[data-app] :is(button, a[href], select, textarea)')) if (shown(e) && box(e).width > 1 && box(e).height < 43.5) out.push(`small: ${Math.round(box(e).height)} high, ${text(e)}`)
      const top = id => { const e = document.querySelector(`[data-card=${id}]`); return e && box(e) }
      // The order of weight on a phone.
      if (innerWidth < 768 && state !== 'new') {
        const order = ['needs', 'numbers', 'live', 'agents', 'spending', 'recent', 'projects', 'coming', 'problems'].filter(id => id !== 'spending' || design === 'a').map(id => [id, id === 'numbers' ? box(document.querySelector('[data-numbers]')) : top(id)]).filter(x => x[1])
        order.forEach(([id, r], i) => { if (i && r.top < order[i - 1][1].bottom) out.push(`${id} stands above ${order[i - 1][0]}`) })
      }
      // The longest questions of all may push something out of it. The first view of a laptop: what needs the owner, the key numbers and the spending as a whole, and the live runs.
      if (innerWidth === 1440 && state !== 'new' && state !== 'longest') {
        for (const id of ['needs', 'spending']) if (top(id) && top(id).bottom > innerHeight) out.push(`first view: ${id} ends at ${Math.round(top(id).bottom)}`)
        if (!top('spending')) out.push('first view: no spending')
        if (box(document.querySelector('[data-numbers]')).bottom > innerHeight) out.push('first view: numbers')
        const rows = [...document.querySelectorAll('[data-card=live] tbody tr')]
        const inView = rows.filter(r => box(r).bottom <= innerHeight).length
        if (inView < Math.min(3, rows.length)) out.push(`first view: ${inView} of ${rows.length} live runs`)
      }
      return [...new Set(out)]
    }, { at, state, theme, design })
    seen++
    for (const f of found) fail(`${width} ${theme} ${design}/${state}: ${f}`)
    if (shots) await page.screenshot({ path: join(shots, `${design}-${state}-${width}-${theme}.png`) })
  }
  await page.close()
})

// Each link of Home opens a page that exists.
await all(['a', 'b'].flatMap(d => states.filter(s => s !== 'away' && s !== 'longest').flatMap(s => [1440, 390].map(width => ({ d, s, width })))), async ({ d, s, width }) => {
  let now = ''
  const page = await newPage(width, text => fail(`link ${now}: ${text}`))
  await open(page, `${d}/${s}`)
  const to = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-home] a')].map(a => a.getAttribute('href')))])
  for (now of to) {
    await page.evaluate(at => { location.hash = at }, now)
    await page.waitForTimeout(140)
    links++
    const wrong = await page.evaluate(() => document.querySelector('[data-home]') ? 'still on Home' : (document.querySelector('[data-loading] button') ? 'no answer' : undefined) ?? /There is no (such|page)|Not in this sketch|does not do that/.exec(document.querySelector('[data-app]').innerText)?.[0] ?? (document.querySelector('[data-app] main') ? '' : 'no page'))
    if (wrong) fail(`link ${d}/${s} ${now}: ${wrong}`)
  }
  await page.close()
})
await browser.close()
console.log(`${seen} screens looked at, ${links} links opened, ${bad} problems`)
process.exit(bad ? 1 : 0)
