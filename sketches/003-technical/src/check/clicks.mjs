import { createRequire } from 'node:module'
import { resolve } from 'node:path'

// The clicks of round 003 at both widths. node clicks.mjs <index.html>   (run from the build folder)
const { chromium } = createRequire(resolve(process.cwd(), 'node_modules/x.js'))('playwright-core')
const url = `file://${resolve(process.argv[2])}`
const browser = await chromium.launch({ channel: 'chrome' })
let bad = 0
for (const [width, height] of [[1440, 900], [390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(m.text()))
  page.on('request', r => !/^(?:file|data|blob|about):/.test(r.url()) && errors.push(`network ${r.url()}`))
  const ok = (name, pass, more = '') => { bad += pass ? 0 : 1; console.log(`${width} ${pass ? 'ok  ' : 'FAIL'} ${name} ${more}`) }
  const secs = t => t.split(':').reduce((n, x) => n * 60 + Number(x), 0)
  const shown = '[data-panel] '
  await page.goto(`${url}#/projects/landing/form`)
  await page.waitForTimeout(1200)
  const step = id => page.locator(`${shown}[data-step=${id}]`)
  // Sums
  const sums = await page.locator('[data-panel]').evaluate((el) => {
    const rows = [...el.querySelectorAll('[data-step]')].map(r => r.innerText.split('\n').map(x => x.trim()).filter(Boolean))
    return { rows: rows.length, starts: rows.map(r => r[0]), kinds: [...el.querySelectorAll('[data-kind]')].map(b => b.innerText.replace(/\s+/g, ' ')) }
  })
  ok('step times only go up', sums.starts.every((t, i, a) => !i || secs(t) >= secs(a[i - 1])), sums.kinds.join(', '))
  // Open and close
  await step('s12').locator('button').first().click()
  ok('failed step opens with its error', await step('s12').getByText('AssertionError').isVisible())
  await step('s12').getByRole('button', { name: 'Output', exact: true }).click()
  ok('raw output', await step('s12').getByText('Object.is equality').isVisible())
  await step('s12').locator('button').first().click()
  ok('and closes', !(await step('s12').getByText('AssertionError').isVisible()))
  for (const [id, add] of [['s05', 9], ['s06', 11], ['s07', 50], ['s10', 18], ['s11', 39], ['s20', 24]]) {
    await step(id).locator('button').first().click()
    const rows = await step(id).locator('pre code > span').count()
    ok(`${id} shows as many lines as it says`, rows === add && (await step(id).locator('button').first().innerText()).includes(`+${add}`), `${rows}`)
    await step(id).locator('button').first().click()
  }
  await step('s04').locator('button').first().click()
  ok('a thought opens', await step('s04').getByText('one component').isVisible())
  // Filter
  for (const [k, n] of [['failed', 1], ['commands', 7], ['files', 10], ['think', 5]]) {
    await page.locator(`[data-kind=${k}]`).click()
    ok(`filter ${k}`, await page.locator(`${shown}[data-step]`).count() === n)
  }
  await page.locator('[data-kind=all]').click()
  // Trace
  if (width > 768) {
    await page.locator('[data-trace] button').nth(9).click()
    await page.waitForTimeout(200)
    ok('trace opens its step', await step('s14').getByText('src/lib/email.ts').last().isVisible())
  }
  // Copy
  await page.locator(`${shown}[data-copy=run_8f21c4]`).locator('visible=true').click()
  await page.waitForTimeout(300)
  ok('copy the run ID', await page.locator(`${shown}[aria-label=Copied]`).locator('visible=true').count() === 1)
  // Pause and follow
  const live = page.locator(`${shown}[data-follow]`)
  await live.click()
  const held = await step('s23').locator('pre').innerText()
  await page.waitForTimeout(2200)
  ok('pause holds the output', held === await step('s23').locator('pre').innerText(), await live.innerText())
  await live.click()
  await page.waitForTimeout(1200)
  ok('follow goes on', held !== await step('s23').locator('pre').innerText())
  // Context
  await page.locator('[data-context]').locator('visible=true').click()
  ok('context opens', await page.getByText('of that from cache').isVisible())
  await page.keyboard.press('Escape')
  // More time, stop, continue
  const button = name => page.locator(shown).getByRole('button', { name, exact: true }).locator('visible=true')
  await button('Add 10 min').click()
  ok('more time', await page.locator(shown).getByText('limit 30:00').locator('visible=true').count() === 1)
  await button('Stop').click()
  const at = await page.locator(`${shown}[data-elapsed]`).locator('visible=true').innerText()
  await page.waitForTimeout(1500)
  ok('stop holds the clock', at === await page.locator(`${shown}[data-elapsed]`).locator('visible=true').innerText(), at)
  await button('Continue').click()
  ok('continue runs the command again', await step('s24').isVisible())
  await page.locator(`${shown}textarea`).fill('Use the same form in section 6.')
  await page.locator(`${shown}[aria-label=Send]`).click()
  await page.waitForTimeout(1800)
  ok('reply is answered', await page.getByText('Got it. I will work that in now.').first().isVisible())
  // Profile
  await page.goto(`${url}#/company/engineer`)
  await page.waitForTimeout(500)
  await page.locator('[data-tool=add_package]').click()
  await page.locator('[data-permission=deny]').click()
  ok('permission changes', (await page.locator('[data-tool=add_package]').innerText()).includes('Deny'))
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const box = page.getByRole('textbox', { name: 'Instructions' })
  await box.fill(`${await box.inputValue()}\n- One more rule.`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  ok('instructions save', await page.getByText('- One more rule.').isVisible() && await page.getByText('23 lines').isVisible())
  await page.locator('main table a').nth(1).click()
  await page.waitForTimeout(400)
  ok('a run opens its thread', page.url().endsWith('/projects/landing/speed'))
  // The other threads are runs too
  const go = async (route) => { await page.goto(`${url}#${route}`); await page.waitForTimeout(500) }
  for (const [id, steps, end] of [['compare', 14, 'Lead with that'], ['design', 16, 'Pick A'], ['examples', 15, 'Give 10 more min'], ['brief', 13, 'Stop'], ['logo', 12, 'Under 24 px'], ['speed', 10, 'It takes 4.8 seconds']]) {
    await go(`/projects/landing/${id}`)
    const rows = await page.locator(`${shown}[data-step]`).evaluateAll(l => l.map(r => r.innerText.split('\n')[0]))
    ok(`${id} opens as a run`, rows.length === steps && rows.every((t, i, a) => !i || secs(t) >= secs(a[i - 1])) && await page.locator('[data-panel]').getByText(end).locator('visible=true').count() > 0, `${rows.length} steps`)
    await page.locator(`${shown}[data-step]`).nth(1).locator('button').first().click()
    ok(`${id}, a step opens`, await page.locator(`${shown}[data-step]`).nth(1).locator('[data-state=open]').count() > 0)
  }
  await go('/projects/landing/page')
  ok('a thread that waits says so', await page.locator('[data-panel]').getByText('Not started', { exact: true }).isVisible() && await page.locator(`${shown}[data-step]`).count() === 0)
  // One run, the same facts everywhere
  await go('/projects/landing/faq')
  const line = (await page.locator(`${shown}[data-facts]`).locator('visible=true').innerText()).replace(/\s+/g, ' ')
  const [time, tokens] = [line.match(/\d+:\d\d/)[0], line.match(/([\d.]+k) tokens in/)[1]]
  const places = { '/projects/landing/board': '[data-column=done] tr[data-card=faq]', '/company/researcher': '[data-name="Recent runs"] tr:has([data-copy=run_95a2f3])', '/activity': '[data-details]' }
  for (const [route, sel] of Object.entries(places)) {
    await go(route)
    if (route === '/activity') {
      if (width < 1024) await page.getByRole('button', { name: 'What happened' }).click()
      await page.locator('tr[data-event=done]', { hasText: 'questions people ask' }).click()
    }
    const text = await page.locator(sel).evaluate(e => e.textContent)
    ok(`run_95a2f3 is the same on ${route}`, text.includes(time) && text.includes(tokens), `${time} ${tokens}`)
  }
  // Activity details, filters
  await page.locator('[data-kind=problems]').click()
  ok('problems only', await page.locator('[data-event=start]').count() === 0 && await page.locator('[data-event=fail]').count() === 4)
  // Hiring shows the tools that come with a plugin
  await go('/company/hire')
  const before = await page.locator('[data-review] [data-has]').count()
  await page.getByRole('checkbox', { name: /Web search/ }).click()
  ok('a plugin brings its tools', await page.locator('[data-review] [data-has]').count() === before + 1 && await page.locator('[data-review] [data-has=web-search]').isVisible())
  // Model test
  await go('/settings/models')
  if (width > 768) { await page.locator('[data-model=zai]').getByRole('button', { name: 'Test connection' }).click(); await page.waitForTimeout(1200); ok('model test', await page.getByText('just now, 0.8 s').isVisible()) }
  ok('no page errors, no requests', !errors.length, errors.join(' | '))
  await page.close()
}
// To the end, on a fast clock
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('pageerror', e => (bad++, console.log('PAGE ERROR', e.message)))
await page.clock.install()
await page.goto(`${url}#/projects/landing/form`)
await page.clock.runFor(150_000)
const end = await page.locator('[data-panel]').innerText()
const done = /600 passed/.test(end) && /a07d3e2/.test(end) && /two commits/.test(end) && /Done/.test(end)
bad += done ? 0 : 1
console.log(`${done ? 'ok  ' : 'FAIL'} the run finishes`, end.match(/Time used\s+([\d:]+)/)?.[1])
await browser.close()
console.log(bad ? `${bad} failed` : 'all passed')
