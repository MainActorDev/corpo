import { createRequire } from 'node:module'
import { resolve } from 'node:path'

// node actions.mjs <sketch folder>   (run from the build folder)
const require = createRequire(resolve(process.cwd(), 'node_modules/x.js'))
const { chromium } = require('playwright-core')
const root = process.argv[2]
const browser = await chromium.launch({ channel: 'chrome' })
let failed = 0
const errors = []
const requests = []

async function open(dir, w = 1440, h = 900) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  page.setDefaultTimeout(4000)
  page.on('pageerror', e => errors.push(`${dir}: ${e.message}`))
  page.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(`${dir}: ${m.text()}`))
  page.on('request', r => !/^(?:file|data):/.test(r.url()) && requests.push(r.url()))
  await page.goto(`file://${resolve(root, dir, 'index.html')}`)
  return page
}
async function check(name, run) {
  try {
    const ok = await run()
    if (ok === false)
      throw new Error('condition is false')
    console.log('ok  ', name)
  }
  catch (e) {
    failed++
    console.log('FAIL', name, e.message.split('\n')[0])
  }
}
const see = (page, text) => page.getByText(text, { exact: false }).locator('visible=true').first().waitFor()
const rowIn = (page, group, id) => page.locator(`[data-group="${group}"] [data-row=${id}]`).waitFor()
const noSideways = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

for (const [v, dir] of [['A', 'a-channel'], ['B', 'b-workbench']]) {
  const doneGroup = v === 'A' ? 'Threads' : 'Done'
  const workGroup = v === 'A' ? 'Threads' : 'Working'
  let page = await open(dir)
  const row = id => page.click(`[data-row=${id}]`)

  for (const [id, text] of [['compare', 'Steward pairs a runtime'], ['brief', 'Comparison received from Researcher'], ['design', 'Which direction should I finish?'], ['examples', 'Keep looking?'], ['post', 'Starts when the page brief is done']])
    await check(`${v} open thread ${id}`, async () => { await row(id); await see(page, text) })

  await check(`${v} waiting thread links to the brief`, async () => { await row('post'); await page.getByRole('button', { name: 'Open the brief' }).click(); await see(page, 'Resumed after a restart') })
  await check(`${v} open comparison from the handoff`, async () => { await page.click('[data-handoff] button'); await see(page, 'LangGraph') ; await page.locator('[data-doc] table').waitFor() })
  await check(`${v} fold and open steps, tool, sources`, async () => {
    if (v === 'A')
      await page.getByRole('button', { name: 'Back to thread' }).click()
    await page.getByRole('button', { name: '2 of 4 steps done' }).click()
    await page.getByText('Check the length').waitFor({ state: 'hidden' })
    await row('compare')
    await page.getByRole('button', { name: /Web search/ }).click()
    await see(page, 'Langfuse tracing')
    await page.getByRole('button', { name: /Used 3 sources/ }).click()
    await page.locator('a[href="https://langfuse.com"]').waitFor()
  })
  await check(`${v} preview direction B`, async () => {
    await row('design')
    await page.locator('[data-pick]').getByRole('button', { name: 'Preview direction B' }).click()
    await page.locator('[data-doc]').getByText('B, story first').waitFor()
    if (v === 'A')
      await page.getByRole('button', { name: 'Back to thread' }).click()
  })
  await check(`${v} pick B: leaves Needs you, goes to Done`, async () => {
    await page.getByRole('button', { name: 'Pick B' }).click()
    await see(page, 'You picked B')
    await rowIn(page, doneGroup, 'design')
    return await page.locator('[data-group="Needs you"] [data-row=design]').count() === 0
      && /Done/.test(await page.locator('main, [data-panel]').allInnerTexts().then(t => t.join(' ')))
  })
  await check(`${v} give 10 more min: goes to Working`, async () => {
    await row('examples')
    await page.locator('[data-limit]').last().getByRole('button', { name: 'Give 10 more min' }).click()
    await rowIn(page, workGroup, 'examples')
    await see(page, '10 of 20 min')
    return await page.locator('[data-group="Needs you"]').count() === 0
  })
  await check(`${v} send in a thread`, async () => {
    const box = page.locator('textarea').last()
    await box.fill('Keep them short')
    await box.press('Enter')
    await page.locator('.is-user', { hasText: 'Keep them short' }).waitFor()
    return await box.inputValue() === ''
  })
  await check(`${v} @ opens the agent picker, keyboard choice, send`, async () => {
    const box = page.locator('textarea').last()
    await box.click()
    await page.keyboard.type('Hi @')
    await page.getByPlaceholder('Find an agent').waitFor()
    await page.keyboard.type('Desi')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(100)
    if (await box.inputValue() !== 'Hi @Designer ')
      throw new Error(`textarea is "${await box.inputValue()}"`)
    await page.keyboard.type('nice')
    await page.keyboard.press('Enter')
    await page.locator('.is-user', { hasText: 'Hi @Designer nice' }).waitFor()
  })
  await check(`${v} send in the project chat`, async () => {
    if (v === 'B')
      await row('chat')
    const box = page.getByPlaceholder('Message the project')
    await box.fill('Thanks all')
    await page.locator('main').getByRole('button', { name: 'Send' }).click()
    await page.locator('.is-user', { hasText: 'Thanks all' }).waitFor()
  })
  await check(`${v} open comparison from the project chat`, async () => { await page.locator('main [data-open-doc]').first().click(); await page.locator('[data-doc] table').waitFor() })
  await check(`${v} dark and light`, async () => {
    await page.getByRole('button', { name: 'Use dark theme' }).click()
    const dark = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    await page.getByRole('button', { name: 'Use light theme' }).click()
    return dark !== await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  })
  if (v === 'A') {
    await check('A close thread, other project, back', async () => {
      await page.locator('[data-doc]').getByRole('button', { name: 'Close' }).click()
      await page.getByRole('button', { name: 'Docs refresh' }).click()
      await see(page, 'Nothing here yet')
      await page.getByRole('button', { name: 'Steward landing page' }).click()
      await see(page, 'Write the page brief')
    })
  }
  await page.close()

  page = await open(dir)
  await check(`${v} accept as is: goes to Done with a result`, async () => {
    await page.click('[data-row=examples]')
    await page.locator('[data-limit]').last().getByRole('button', { name: 'Accept as is' }).click()
    await rowIn(page, doneGroup, 'examples')
    await page.locator('[data-open-doc]', { hasText: 'Launch post examples' }).last().click()
    await page.locator('[data-doc]').getByText('Names the problem first').waitFor()
  })
  await check(`${v} neither: Designer works again`, async () => {
    await page.click('[data-row=design]')
    await page.getByRole('button', { name: 'Neither' }).click()
    await rowIn(page, workGroup, 'design')
    await see(page, 'Drawing two new directions')
  })
  await check(`${v} keyboard focus is visible`, async () => {
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    return page.evaluate(() => {
      const s = getComputedStyle(document.activeElement)
      return document.activeElement !== document.body && (s.boxShadow !== 'none' || s.outlineStyle !== 'none')
    })
  })
  await page.close()

  for (const [w, h] of [[760, 900], [375, 812]]) {
    page = await open(dir, w, h)
    await check(`${v} ${w}: list, thread, result, back`, async () => {
      if (v === 'A') {
        await page.getByRole('button', { name: /Open projects and threads/ }).click()
        await page.click('[data-row=brief]')
        await page.click('[data-handoff] button')
        await page.locator('[data-doc] table').waitFor()
        if (!await noSideways(page))
          return false
        await page.getByRole('button', { name: 'Back to thread' }).click()
        await page.getByRole('button', { name: 'Close thread' }).click()
        await page.locator('[data-panel]').waitFor({ state: 'detached' })
      }
      else {
        await page.getByRole('button', { name: 'Result' }).click()
        await page.locator('[data-doc]').waitFor()
        await page.keyboard.press('Escape')
        await page.locator('[data-doc]').waitFor({ state: 'detached' })
        if (w < 720)
          await page.getByRole('button', { name: 'All threads' }).click()
        await page.click('[data-row=brief]')
        await page.click('[data-handoff] button')
        await page.locator('[data-doc] table').waitFor()
      }
      return noSideways(page)
    })
    await page.close()
  }
}
await browser.close()
console.log('page errors:', errors.length, [...new Set(errors)].join('\n'))
console.log('network requests:', requests.length, requests.join(' '))
console.log(failed ? `${failed} FAILED` : 'all passed')
