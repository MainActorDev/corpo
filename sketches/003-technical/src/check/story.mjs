import { createRequire } from 'node:module'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// node story.mjs <index.html> <width>x<height>   Runs the owner's story and the other actions. Exits 1 on a failure.
const { chromium } = createRequire(resolve(process.cwd(), 'node_modules/x.js'))('playwright-core')
const [file, size] = process.argv.slice(2)
const [width, height] = size.split('x').map(Number)
const phone = width < 768
const url = `file://${resolve(file)}`
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width, height }, hasTouch: phone })
page.setDefaultTimeout(5000)
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(m.text()))
page.on('request', r => !/^(?:file|data|blob):/.test(r.url()) && errors.push(`network ${r.url()}`))
let failed = 0
async function step(name, run) {
  try {
    const r = await run()
    if (r === false)
      throw new Error('not as expected')
    console.log('ok  ', name)
  }
  catch (e) {
    failed++
    console.log('FAIL', name, e.message.split('\n')[0])
  }
}
const see = (t, o) => page.getByText(t, o).first().waitFor()
const click = (name, exact = true) => page.getByRole('button', { name, exact }).first().click()
const at = async part => page.waitForURL(u => u.hash.includes(part))
const go = async (hash) => { await page.evaluate(h => location.hash = h, hash); await page.waitForTimeout(250) }

await page.goto(url)
await step('wrong password', async () => { await page.fill('#password', 'nope'); await click('Continue'); await see('Wrong password. 4 tries left.') })
await step('reset link and back', async () => { await click('Reset password'); await click('Send the link'); await see('Check your email'); await click('Back to sign in') })
await step('right password', async () => { await page.fill('#password', 'steward'); await click('Continue'); await see('Enter your code') })
await step('wrong code', async () => { await page.keyboard.type('111111'); await see('Wrong code', { exact: false }) })
await step('right code opens Home', async () => { await page.keyboard.type('246810'); await at('/home'); await see('2 questions for you') })
await step('Home to project chat', async () => {
  if (phone) { await page.getByRole('link', { name: 'Projects' }).click(); await page.getByRole('link', { name: 'Steward landing page' }).click() }
  else await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await see('Two directions are ready.')
})
const composer = () => page.getByRole('textbox', { name: 'Message the project' })
await step('mention, attach and send', async () => {
  await composer().fill('Please keep it short ')
  await composer().press('End'); await composer().pressSequentially('@')
  await page.locator('[data-picker] input').fill('Desi'); await page.keyboard.press('Enter')
  const f = resolve(mkdtempSync(resolve(process.cwd(), 'tmp-')), 'notes.txt'); writeFileSync(f, 'x')
  await page.locator('input[type=file]').first().setInputFiles(f)
  await see('notes.txt')
  await composer().press('Enter')
  await see('Please keep it short', { exact: false }); await see('Sent to the Designer.')
})
await step('open a thread', async () => { await page.locator('[data-thread=design]').click(); await page.locator('[data-panel] [data-pick]').waitFor() })
await step('open the handoff and return', async () => { await page.locator('[data-handoff]').click(); await page.locator('[data-open-doc]').waitFor(); await click('Back to the thread') })
await step('compare large', async () => { await click('Compare large'); await at('/decide'); await page.locator('[data-direction=B]').waitFor() })
if (phone)
  await step('swipe to B', async () => { await page.locator('[data-swipe]').evaluate(e => e.scrollTo(e.scrollWidth, 0)); await page.locator('[data-choose=B]').waitFor(); await page.getByRole('button', { name: 'A, product first' }).click(); await page.locator('[data-choose=A]').waitFor() })
else
  await step('only A, then side by side', async () => { await page.click('[data-kind=A]'); if (await page.locator('[data-direction]').count() !== 1) return false; await page.click('[data-kind=both]') })
await step('neither says what happens', async () => { await click('Neither, give feedback'); await see('It gets up to 15 more min', { exact: false }); await click('Mix A and B'); await click('Cancel'); await page.waitForTimeout(400) })
await step('pick A, undo, pick A', async () => { await page.click('[data-choose=A]'); await see('You picked A'); await click('Undo'); await page.click('[data-choose=A]'); await see('You picked A') })
await step('Home updates', async () => { await click('Back to Home'); await see('One question for you'); await page.locator('[data-finished=design]').waitFor(); return await page.locator('[data-need=design]').count() === 0 })
await step('give 10 more min', async () => { await click('Give 10 more min'); await see('Nothing needs you right now'); await page.locator('[data-working=examples]').waitFor() })
await step('stop and continue', async () => { await go('#/projects/landing/brief'); await click('Stop'); await see('You stopped this'); await click('Continue'); await page.getByRole('button', { name: 'Stop', exact: true }).waitFor() })
await step('add 10 min', async () => { await click('Add 10 min'); await page.getByText('limit 25:00').locator('visible=true').first().waitFor() })
await step('reply in a thread', async () => { const t = page.getByRole('textbox', { name: 'Reply to the Product Manager' }); await t.fill('Keep it to one page'); await t.press('Enter'); await see('Got it. I will work that in now.') })
await step('waiting thread', async () => { await go('#/projects/landing/post'); await see('Starts when the page brief is done') })
await step('filter threads', async () => { await go(phone ? '#/projects' : '#/projects/landing'); if (!phone && width < 1024) await click('Show projects and threads'); await page.locator('[data-filter]').click(); await page.getByRole('menuitem', { name: 'Done' }).click(); return await page.locator('[data-group]').count() === 1 })
await step('search', async () => { await go('#/home'); await page.keyboard.press('ControlOrMeta+k'); await page.getByRole('textbox', { name: 'Search' }).or(page.getByLabel('Search', { exact: true })).last().fill('logo'); await page.waitForTimeout(150); await page.getByRole('option', { name: 'Logo, small sizes', exact: false }).click(); await at('logo'); await page.locator('[data-open-doc]').waitFor() })
await step('notifications', async () => { await go('#/home'); await page.getByRole('button', { name: /Notifications/ }).click(); await page.getByRole('button', { name: /Comparison is done/ }).click(); await at('/compare') })
await step('reconnecting queues a message', async () => {
  if (phone) { await go('#/more'); await page.getByRole('button', { name: /Demo: connection/ }).click() }
  else { await click('Your account'); await page.getByRole('menuitem', { name: /lose the connection/ }).click() }
  await go('#/projects/landing'); await composer().fill('Sent offline'); await composer().press('Enter'); await see('Waiting to send'); await click('Try now'); await page.getByText('Waiting to send').waitFor({ state: 'detached' })
})
await step('dark theme', async () => {
  // Dark is where this round starts, so go to light and back.
  for (const dark of [false, true]) {
    if (phone) { await go('#/more'); await page.getByRole('button', { name: /Theme/ }).click() }
    else { await click('Your account'); await page.getByRole('menuitem', { name: /Use (?:dark|light) theme/ }).click() }
    await page.waitForTimeout(200)
    if (await page.evaluate(() => document.documentElement.classList.contains('dark')) !== dark) return false
  }
})
await step('empty project', async () => { await go('#/projects/docs'); await click('Write a plan first'); await see('Sent to the Product Manager.') })
await step('board card opens its thread', async () => {
  await go('#/projects/landing/board')
  await page.locator('[data-column=waiting] [data-waits]').first().waitFor()
  const done = await page.locator('[data-column=done] [data-card]').count()
  await page.locator('[data-card=brief]').click(); await at('/landing/brief')
  await go('#/activity'); if (width < 1024) await click('What happened')
  await see(`${done} tasks done this week`)
  await go('#/home'); await see(`${done} of 13 tasks`)
})
await step('files: older version, comment, approve', async () => {
  await go('#/projects/landing/files'); await page.locator('[data-result=comparison] button').first().click()
  await page.locator('[data-version="1"]').click(); await see('Version 1, replaced by version 2'); await click('Show the newest')
  await page.getByRole('textbox', { name: 'Comment' }).fill('Good, short.'); await click('Comment'); await see('Good, short.')
  await click('Approve'); await page.locator('[data-file-state]', { hasText: 'Approved' }).waitFor()
})
await step('files: ask for changes', async () => {
  await go('#/projects/landing/files?doc=faq'); await click('Ask for changes'); await page.getByRole('textbox', { name: 'What should change' }).fill('Add one about price'); await click('Send to the Researcher')
  await page.locator('[data-file-state]', { hasText: 'Changes asked' }).waitFor(); await click('Thread'); await see('Add one about price')
})
await step('company agrees with Home', async () => {
  await go('#/home'); const n = await page.locator('[data-working]').count()
  await go('#/company'); await see(`${n} of 5 agents are working`)
})
await step('hire a Video Editor', async () => {
  await click('Hire an agent'); await page.locator('[data-role=video]').click(); await click('Approve and hire')
  await see('Video Editor joined Marketing'); await page.locator('[data-dept=Marketing] [data-agent-tile=video-editor] [data-agent=video]').waitFor()
})
await step('install a plugin: no agent has it at first', async () => {
  await go('#/plugins'); await page.locator('[data-find]').fill('video'); await page.locator('[data-plugin-row=video-cutter]').click()
  await click('Install'); await see('Installed. Which agents may use it?'); await page.locator('[data-none]').waitFor()
  await page.getByRole('switch', { name: 'Let the Video Editor use Video cutter' }).click()
  return await page.locator('[data-none]').count() === 0
})
await step('the new profile shows the plugin', async () => { await go('#/company/video-editor'); await page.locator('[data-has=video-cutter]').waitFor(); await see('Free for work') })
await step('activity shows it all', async () => {
  await go('#/activity'); if (width < 1024) await click('What happened')
  for (const x of ['Approved: Comparison', 'Hired a Video Editor', 'Installed Video cutter', 'Let the Video Editor use Video cutter', 'A step failed: testing the email check']) await see(x, { exact: false })
  await page.locator('[data-kind=problems]').click(); await page.locator('[data-event=fail]').first().waitFor()
  return await page.locator('[data-event=done]').count() === 0
})
await step('edit instructions', async () => { await go('#/company/writer'); await click('Edit'); await page.getByRole('textbox', { name: 'Instructions' }).fill('Write short.'); await click('Save'); await see('Write short.') })
await step('plugin asks for access', async () => { await go('#/plugins'); await page.locator('[data-asks]').waitFor(); await click('Review'); await click('Allow and update'); await see('New access allowed'); await see('Send email to you') })
await step('fix the AI model', async () => {
  await go('#/settings/models'); await see('OpenAI is disconnected'); await click('Add a new key')
  await page.fill('#key-OpenAI', 'wrong'); await page.locator('[data-model=openai]').getByRole('button', { name: 'Test connection' }).click(); await see('The provider refused this key', { exact: false })
  await page.fill('#key-OpenAI', 'sk-sample-1234'); await page.locator('[data-model=openai]').getByRole('button', { name: 'Test connection' }).click(); await page.locator('[data-model=openai][data-state=ok]').waitFor()
})
await step('theme in Settings', async () => {
  await go('#/settings/appearance'); await page.locator('[data-theme=light]').click(); const light = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  await page.locator('[data-theme=dark]').click(); return !light && await page.evaluate(() => document.documentElement.classList.contains('dark'))
})
await step('every settings section opens', async () => { for (const [id, h] of [['profile', 'Profile and sign-in'], ['company', 'Company'], ['limits', 'Limits'], ['notifications', 'Notifications'], ['secrets', 'Secrets'], ['server', 'Server']]) { await go(`#/settings/${id}`); await page.getByRole('heading', { level: 2, name: h, exact: true }).waitFor() } })
await step('new project', async () => {
  await go('#/projects/new'); await page.getByRole('textbox', { name: 'Goal' }).fill('Write a welcome mail for new users'); await page.locator('[data-pick-agent=writer]').click(); await click('Create project')
  await page.locator('[data-first-step]').waitFor(); await click('Ask for a plan'); await see('Sent to the Product Manager.')
})
await step('first-time setup', async () => {
  await go('#/setup'); await page.fill('#cname', 'Night Shift'); await click('Continue')
  await page.fill('[id="key-Z.ai"]', 'bad'); await click('Test connection'); await see('The provider refused this key', { exact: false })
  await page.fill('[id="key-Z.ai"]', 'sk-sample-1234'); await click('Test connection'); await see('Connected. Z.ai answered', { exact: false }); await click('Continue')
  await page.locator('[data-setup-dept=Product]').click(); await page.locator('[data-setup-dept=Design]').click(); await click('Continue')
  await click('Plan the next month'); await click('Open the company'); await page.locator('[data-first-step]').waitFor(); await go('#/home'); await see('Night Shift')
})
await step('send feedback instead of a pick', async () => {
  await page.reload(); await go('#/projects/landing/decide'); await click('Neither, give feedback'); await page.waitForTimeout(500); await click('Too much text'); await click('Send feedback'); await see('Two new directions are on the way'); await click('Open the thread'); await see('Too much text')
})
await step('brief finishes and the launch post starts', async () => {
  await page.clock.install(); await page.goto(`${url}#/home`); await page.reload(); await page.clock.runFor(150_000)
  await page.locator('[data-finished=brief]').waitFor(); await page.locator('[data-working=post]').waitFor()
})
console.log(size, 'failed', failed, 'page errors', errors.length, errors.slice(0, 4))
await browser.close()
process.exit(failed || errors.length ? 1 : 0)
