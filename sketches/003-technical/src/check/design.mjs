import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// node design.mjs <index.html> <out folder> [id,id]   Draws every screen in both modes the way the design tool does, and checks it.
const { chromium } = createRequire(resolve(process.cwd(), 'node_modules/x.js'))('playwright-core')
const [file, out, only] = process.argv.slice(2)
// TOOLS: the folder with the design tool's walk.js and record.js. Without it, only size, cut-offs and errors are checked.
const tools = process.env.TOOLS ?? ''
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(m.text()))
page.on('request', r => !/^(?:file|data|blob):/.test(r.url()) && errors.push(`network ${r.url()}`))
const walker = existsSync(`${tools}/walk.js`)
if (walker)
  await page.addInitScript(`${readFileSync(`${tools}/record.js`, 'utf8')}\n${readFileSync(`${tools}/walk.js`, 'utf8')}`)
await page.goto(`file://${resolve(file)}`)
const { flow, modes, tokens } = await page.evaluate(() => ({ flow: DESIGN.flow, modes: DESIGN.modes, tokens: DESIGN.tokens }))
const ids = flow.flatMap(([, l]) => l.map(s => s[0])).filter(id => !only || only.split(',').includes(id))
let bad = 0
for (const mode of modes) {
  for (const id of ids) {
    const before = errors.length
    await page.evaluate(([i, m]) => { window._el = DESIGN.render(i, m) }, [id, mode])
    await page.waitForTimeout(160)
    const r = await page.evaluate(([walker, id, mode]) => {
      const box = _el.getBoundingClientRect()
      const phone = id.endsWith('-phone')
      const seen = [..._el.querySelectorAll('*')].filter(e => !e.closest('[inert], svg') && e.checkVisibility())
      // Cut off: a box that can scroll and holds more than it shows.
      const cut = seen.filter(e => { const c = getComputedStyle(e); return (/auto|scroll/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 2) || (/auto|scroll/.test(c.overflowX) && e.scrollWidth > e.clientWidth + 2) }).map(e => e.dataset.name || e.className.slice(0, 40))
      const past = seen.filter(e => !e.closest('[data-live], [data-swipe]')).filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && !e.closest('.sr-only') && (b.right > box.right + 1 || b.bottom > box.bottom + 1) }).map(e => e.className.toString().slice(0, 50))
      const problems = []
      if (Math.abs(box.width - (phone ? 390 : 1440)) > 0.5 || box.height < (phone ? 844 : 900) - 0.5) problems.push(`size ${box.width}x${box.height}`)
      if (cut.length) problems.push(`cut ${cut.slice(0, 3)}`)
      if (past.length) problems.push(`past the edge ${past.length}: ${past.slice(0, 2)}`)
      if (document.documentElement.classList.contains('dark') !== (mode === 'dark')) problems.push('wrong mode')
      let nodes = 0
      if (walker) {
        window._un = []; window._tf = []
        const colours = []
        const count = (n) => { nodes++; for (const c of [n.bg, n.col, n.grad]) if (c && !/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(c)) colours.push(c); (n.ch ?? []).forEach(count) }
        count(walkScreen(_el))
        if (_un.length) problems.push(`cannot convert ${[...new Set(_un)]}`)
        if (_tf.filter(t => !/^matrix\(1, 0, 0, 1/.test(t[2])).length) problems.push(`scaled ${_tf.length}`)
        if (colours.length) problems.push(`colours ${[...new Set(colours)].slice(0, 3)}`)
      }
      return { size: `${Math.round(box.width)}x${Math.round(box.height)}`, nodes, go: _el.querySelectorAll('[data-go]').length, names: _el.querySelectorAll('[data-name]').length, running: document.getAnimations().length, problems }
    }, [walker, id, mode])
    r.problems.push(...errors.slice(before))
    if (r.running) r.problems.push(`${r.running} running animations`)
    bad += r.problems.length > 0
    console.log(r.problems.length ? 'FAIL' : 'ok  ', mode, id, r.size, `layers ${r.nodes}, links ${r.go}, names ${r.names}`, r.problems.join(' | '))
    if (out && out !== '-') await page.locator('#app').screenshot({ path: resolve(out, `design-${id}-${mode}.png`) })
  }
  console.log(mode, 'tokens', JSON.stringify(await page.evaluate((t) => { const c = getComputedStyle(_el); return t.filter(n => !/^#[0-9a-f]{6}$/.test(c.getPropertyValue(`--${n}`).trim())) }, tokens)), 'match', await page.evaluate(() => { const c = getComputedStyle(_el); const hex = c.backgroundColor.match(/\d+/g).slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join(''); return `#${hex}` === c.getPropertyValue('--c-background').trim() }))
}
console.log('screens', ids.length, 'failed', bad, 'errors', errors.length)
await browser.close()
process.exit(bad ? 1 : 0)
