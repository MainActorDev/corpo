// The same parts measured in the design and in the app: size, type, colours, borders. Prints what differs.
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { FIRST, LAPTOP, PHONE, SECOND, entry, signIn, test, threadOf, untilState } from '../support/test.ts'

const sketch = `file://${fileURLToPath(new URL('../../../sketches/003-technical/index.html', import.meta.url))}`
test.use({ pace: 0.05 })

type Part = [name: string, inDesign: string, inApp: string, ignore?: string[]]
const width = ['width']
const both = ['width', 'height']
const shell: Part[] = [
  ['page', 'body', 'body'], ['rail', 'nav[aria-label=Main]', 'nav[aria-label=Main]'],
  ['rail logo', 'nav[aria-label=Main] > a', 'nav[aria-label=Main] > a'], ['rail item on', 'nav[aria-label=Main] li a[aria-current]', 'nav[aria-label=Main] li a[aria-current]'],
  ['rail item off', 'nav[aria-label=Main] li a:not([aria-current])', 'nav[aria-label=Main] li a:not([aria-current])'], ['page bar', 'main header', 'main header'], ['page title', 'main h1', 'main h1', width],
]
const chat: Part[] = [
  ['sidebar', 'nav[aria-label="Projects and threads"]', 'nav[aria-label="Projects and threads"]'], ['sidebar title', 'nav[aria-label="Projects and threads"] h2', 'nav[aria-label="Projects and threads"] h2', width],
  ['project on', 'nav[aria-label="Projects and threads"] ul a[aria-current]', 'nav[aria-label="Projects and threads"] ul a[aria-current]'], ['filter', '[data-filter]', '[data-filter]', width],
  ['thread row', '[data-group=done] [data-row]', '[data-group=done] [data-row]', ['height']], ['agent name', '[aria-label="Project chat"] .font-semibold', '[aria-label="Project chat"] .font-semibold', width],
  ['card', '[aria-label="Project chat"] .bg-card', '[aria-label="Project chat"] .bg-card', ['height']], ['run line', '[data-runline]', '[data-runline]', both], ['thread link', '[aria-label="Project chat"] [data-thread]', '[aria-label="Project chat"] [data-thread]', width],
  ['composer', '[data-slot=input-group]', '[data-slot=input-group]'], ['composer text', 'textarea', 'textarea', width], ['send', '[aria-label=Send]', '[aria-label=Send]'],
]
const thread: Part[] = [
  ['panel header', '[data-panel] header', '[data-panel] header'], ['panel title', '[data-panel] h2', '[data-panel] h2', both], ['doing', '[data-doing]', '[data-doing]', width], ['elapsed', '[data-elapsed]', '[data-elapsed]', width],
  ['facts', '[data-facts]', '[data-facts]', ['height']], ['strip', '[data-trace] > div', '[data-trace] > div'], ['filter bar', '[data-panel] .sticky', '[data-panel] .sticky'], ['filter on', '[data-panel] [aria-pressed=true]', '[data-panel] [aria-pressed=true]', width],
  ['step', '[data-step] > button', '[data-step] > button'], ['step failed', '[data-step] > button.bg-bad\\/\\[0\\.07\\]', '[data-step] > button.bg-bad\\/\\[0\\.07\\]'], ['outcome', '[data-name=Outcome]', '[data-name=Outcome]', ['height']],
]
const question: Part[] = [['question', '[data-need=examples] h3', '[data-need] h3', both], ['question facts', '[data-need=examples] p.data', '[data-need] p.data', both], ['choice', '[data-need=examples] button:last-of-type', '[data-need] [role=group] button', width]]

async function measure(page: Page, list: Part[], who: 1 | 2) {
  return page.evaluate(({ list, who }) => Object.fromEntries(list.map(p => {
    const e = [...document.querySelectorAll<HTMLElement>(p[who])].find(x => x.checkVisibility() && x.getBoundingClientRect().width > 0)
    if (!e) return [p[0], null]
    const s = getComputedStyle(e)
    const r = e.getBoundingClientRect()
    return [p[0], {
      width: Math.round(r.width), height: Math.round(r.height), font: `${s.fontFamily.split(',')[0]} ${s.fontSize}/${s.lineHeight} ${s.fontWeight} ${s.letterSpacing}`, color: s.color, background: s.backgroundColor,
      padding: s.padding, border: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].join(' '), borderColor: s.borderBottomColor, radius: s.borderRadius,
    }]
  })) as Record<string, Record<string, unknown> | null>, { list, who })
}

for (const [size, viewport] of [['1440', LAPTOP], ['390', PHONE]] as const) {
  test(`numbers ${size}`, async ({ page, site, browser }) => {
    await page.setViewportSize(viewport)
    await signIn(page, site)
    await untilState(page, SECOND, 'needs_you')
    const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
    const design = await browser.newPage({ viewport })
    const phone = size === '390'
    const screens: [string, string, string, Part[]][] = [
      ['chat', '/projects/landing', first.project, [...phone ? [] : shell, ...phone ? chat.slice(5) : chat]],
      ['thread', '/projects/landing/form', first.path, thread], ['question', '/projects/landing/examples', second.path, question], ['needs', '/needs', '/needs', question],
    ]
    for (const [name, route, path, parts] of screens) for (const theme of ['dark', 'light']) {
      await design.goto('about:blank')
      await design.goto(`${sketch}#${route}`)
      await page.goto(path)
      await (name === 'chat' ? entry(page, FIRST) : name === 'thread' ? page.locator('[data-finished]') : page.locator('[data-need]')).waitFor()
      for (const p of [design, page]) { await p.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark'); await p.waitForTimeout(400) }
      const [a, b] = [await measure(design, parts, 1), await measure(page, parts, 2)]
      for (const [part, , , ignore = []] of parts) {
        const [x, y] = [a[part], b[part]]
        if (!x || !y) { console.log(`${size} ${theme} ${name} | ${part}: missing in the ${x ? 'app' : 'design'}`); continue }
        for (const k of Object.keys(x)) if (x[k] !== y[k] && !ignore.includes(k)) console.log(`${size} ${theme} ${name} | ${part}: ${k} ${x[k]} -> ${y[k]}`)
      }
    }
  })
}
