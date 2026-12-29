import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

// node shoot.mjs <sketch folder> <out folder> [name ...]   (run from the build folder)
const require = createRequire(resolve(process.cwd(), 'node_modules/x.js'))
const { chromium } = require('playwright-core')
const [root, out, ...only] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const sizes = [[1440, 900], [1280, 800], [760, 900], [375, 812]]
const browser = await chromium.launch({ channel: 'chrome' })

const count = () => {
  // Words really inside the window: clip every text node to its scroll boxes.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let n = 0
  while (walker.nextNode()) {
    const node = walker.currentNode
    const el = node.parentElement
    if (!node.data.trim() || el.closest('svg,script,style,.sr-only') || !el.checkVisibility())
      continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const r = range.getBoundingClientRect()
    let top = 0
    let bottom = innerHeight
    for (let p = el; p; p = p.parentElement) {
      if (getComputedStyle(p).overflowY !== 'visible') {
        const b = p.getBoundingClientRect()
        top = Math.max(top, b.top)
        bottom = Math.min(bottom, b.bottom)
      }
    }
    if (r.width && r.bottom > top + 2 && r.top < bottom - 2)
      n += node.data.trim().split(/\s+/).length
  }
  return n
}

for (const [v, dir] of [['a', 'a-channel'], ['b', 'b-workbench']]) {
  for (const [w, h, dark] of [...sizes, [1440, 900, true]]) {
    const states = v === 'a' ? ['default', 'thread'] : ['default', 'working']
    for (const state of states) {
      const name = `${v}-${w}${dark ? '-dark' : ''}-${state}`
      if (only.length && !only.some(o => name.startsWith(o)))
        continue
      const page = await browser.newPage({ viewport: { width: w, height: h } })
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      page.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(m.text()))
      await page.goto(`file://${resolve(root, dir, 'index.html')}`)
      await page.waitForTimeout(200)
      if (dark)
        await page.evaluate(() => document.documentElement.classList.add('dark'))
      if (state === 'thread')
        await page.click('[data-thread=design]')
      if (state === 'working') {
        const back = page.getByRole('button', { name: 'All threads' })
        if (await back.isVisible())
          await back.click()
        await page.click('[data-row=brief]')
      }
      await page.waitForTimeout(700)
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      const composer = await page.locator('textarea:visible').last().boundingBox().catch(() => null)
      await page.screenshot({ path: resolve(out, `${name}.png`) })
      console.log(name, 'words', await page.evaluate(count), 'sideways', over, 'composerBottom', composer && Math.round(composer.y + composer.height), 'errors', errors.length, errors.slice(0, 2).join(' | '))
      await page.close()
    }
  }
}
await browser.close()
