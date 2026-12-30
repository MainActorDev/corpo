// The company: hiring, the profile of an agent, and every way to change one.
import type { Page } from '@playwright/test'
import type { AgentAnswer, AgentsAnswer } from '../../server/src/api-types.ts'
import { ready, say, saveProvider, send } from './support/company.ts'
import { HARM } from './support/hostile.ts'
import { call, door, plays, roleOf, turns, work } from './support/outside.ts'
import { LAPTOP, PHONE, api, expect, onNextPost, signIn, test, threadOf, untilState } from './support/test.ts'

test.use({ program: 'real' })
const TASK = 'Write the welcome text'
const script = plays({
  coordinator: turns([call('start_step', { reason: 'The Copywriter writes it.', tasks: [work('Copywriter', TASK)] })], [call('finish', { message: 'The text is in docs/welcome.md.' })]),
  // Every agent that is none of the first ones plays this.
  manager: [call('write_file', { path: 'docs/welcome.md', content: '# Welcome\n' }), { ...call('hand_in'), text: 'The text is ready.' }],
})
const agents = async (page: Page) => (await api<AgentsAnswer>(page, '/api/agents')).agents
const named = async (page: Page, name: string) => (await agents(page)).find(a => a.name === name)!
const detail = async (page: Page, name: string) => (await api<AgentAnswer>(page, `/api/agents/${(await named(page, name)).id}`)).agent
const NONE = { ms: null, tokens: null, micros: null }
/** Over the API, for what a test is not about. */
const make = async (page: Page, name = 'Copywriter', more: object = {}): Promise<string> =>
  (await send<{ agentId: string }>(page, '/api/agents', { name, about: 'Writes texts.', prompt: 'You write.\nShort.', department: '', limits: NONE, modelId: null, plugins: [], ...more })).agentId
const row = (page: Page, name: string) => page.locator(`[data-agent-row="${name}"]`)
const more = async (page: Page, item: string) => {
  await page.locator('[data-more]').click()
  await page.getByRole('menuitem', { name: item }).click()
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const edit = async (page: Page, id: string) => {
  await page.goto(`/company/${id}`)
  await button(page, 'Edit').click()
  await expect(field(page, 'Name')).toBeFocused()
}

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`a hired Copywriter gets work through the chat, and its page shows the run, on a ${size}`, async ({ page, site, outside }) => {
    await page.setViewportSize(viewport)
    outside!.answer = script
    const project = await ready(page, site)
    await page.goto('/needs')
    if (size === 'phone') {
      await page.locator('[data-account]').click()
      await expect(page.getByRole('menuitem')).toHaveText([/Company/, /Web search/, /Settings/, /theme/, /Sign out/])
      await page.getByRole('menuitem', { name: 'Company' }).click()
    }
    else {
      await expect(page.getByRole('navigation', { name: 'Main' }).locator('li')).toHaveText(['Needs you', 'Projects', 'Company', 'Plugins', 'Settings'])
      await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Company' }).click()
    }
    await expect(page.locator('main h2').first()).toHaveText('0 of 4 agents are working')
    await expect(page.locator('[data-no-runs]')).toHaveText('No agent has worked today.')
    // Without a department there is nothing to group by.
    await expect(page.locator('[data-agent-row]')).toHaveCount(4)
    await expect(page.locator('[data-dept] th')).toHaveCount(0)
    await page.getByRole('link', { name: 'Hire an agent' }).click()
    await expect(page.locator('[data-choice=template]')).toHaveAttribute('aria-pressed', 'true')
    await field(page, 'Department').fill('Marketing')
    await expect(page.locator('[data-review]')).toContainText('Joins Marketing')
    await expect(page.locator('[data-tools-of="Built in"] li')).toHaveText(['write_file', 'read_file', 'list_files', 'ask_owner', 'hand_in'])
    await page.getByRole('checkbox', { name: 'Web search' }).click()
    await expect(page.locator('[data-tools-of="Web search"] li')).toHaveText(['web_search', 'web_read'])
    await page.getByRole('checkbox', { name: 'Web search' }).click()
    await button(page, 'Hire').click()
    await expect(page.locator('[data-joined=Copywriter]')).toContainText('It gets work when you ask for it in a project chat.')
    await expect(page.locator('main h2').first()).toBeFocused()
    await expect(page.locator('[data-dept=Marketing] [data-agent-row]')).toHaveCount(1)
    expect(await detail(page, 'Copywriter')).toMatchObject({ department: 'Marketing', maxOutputTokens: 32_000, limits: NONE, version: 1, plugins: [{ allowed: false }] })
    // Nothing of the form is left for the next one.
    await page.goto('/company/hire')
    await expect(field(page, 'Name')).toHaveValue('Copywriter 2')
    await expect(field(page, 'Department')).toHaveValue('')

    await page.goto(`/projects/${project}`)
    await say(page, 'Let the Copywriter write a welcome text')
    await untilState(page, TASK, 'done')
    await page.goto(`/company/${(await named(page, 'Copywriter')).id}`)
    const run = page.locator('[data-run]')
    await expect(run).toContainText(TASK)
    await expect(run).toContainText('Done')
    await expect(run.locator('[data-run-version]')).toHaveText('1')
    await expect(page.locator('[data-fact="Runs this week"]')).toHaveText('1')
    await expect(page.locator('[data-fact="Time this week"]')).toHaveText(/^\d+m \d\ds$/)
    // What has worked stays.
    await page.locator('[data-more]').click()
    await expect(page.getByRole('menuitem')).toHaveText(['Make a copy', 'Pause'])
    await page.keyboard.press('Escape')
    await run.getByRole('link').click()
    await expect(page.locator('[data-panel] h2')).toHaveText(TASK)
    await page.goto('/company')
    await expect(page.locator('[data-lane=Copywriter] [data-run]')).toHaveCount(1)
    // A turn of the Coordinator has no thread of its own, so its bar leads to the chat.
    if (size === 'laptop') {
      await expect(page.locator('[data-lane=Coordinator] [data-run]').first()).toHaveAttribute('href', `/projects/${project}`)
      await row(page, 'Coordinator').locator('td').last().click()
      await expect(page.locator('main h1')).toHaveText('Coordinator')
    }
  })
}

test('a change while it works: the thread says which version it has, and the task ends with that one', async ({ page, site, outside, context }) => {
  const writes = door()
  outside!.answer = async r => {
    if (roleOf(r) === 'manager') await writes.wait()
    return script(r)
  }
  const project = await ready(page, site)
  const id = await make(page)
  await send(page, `/api/projects/${project}/posts`, { text: 'Write a welcome text' })
  await writes.arrived
  const thread = await context.newPage()
  await thread.goto((await threadOf(page, TASK)).path)
  await expect(thread.locator('[data-panel] h2')).toHaveText(TASK)
  await expect(thread.locator('[data-old-instructions]')).toHaveCount(0)
  await page.goto('/company')
  await expect(page.locator('main h2').first()).toHaveText('1 of 5 agents are working')
  await expect(page.locator('[data-fact=Working]')).toHaveText('1 of 4 at once')
  const time = row(page, 'Copywriter').locator('[data-run-time]')
  const before = await time.innerText()
  await expect(time).toHaveText(/^\d+:\d\d of 30:00$/)
  await expect(time).not.toHaveText(before)

  await edit(page, id)
  await field(page, 'Instructions').fill('You write long texts.')
  await button(page, 'Save').click()
  await expect(button(page, 'Edit')).toBeFocused()
  await expect(page.locator('[data-name=Instructions]')).toContainText('You write long texts.')
  await expect(page.locator('[data-version="2"]')).toContainText('Changed: instructions')
  await expect(page.locator('[data-version="2"]')).toContainText('Olive Owner')
  await expect(thread.locator('[data-old-instructions]')).toContainText('Works with version 1 of the instructions. The newest is 2.')
  await expect(thread.locator('[data-old-instructions]').getByRole('link')).toHaveAttribute('href', `/company/${id}`)
  writes.open()
  await untilState(page, TASK, 'done')
  await expect(thread.locator('[data-finished]')).toBeVisible()
  await expect(thread.locator('[data-old-instructions]')).toHaveCount(0)
  await expect(page.locator('[data-run-version]')).toHaveText('1')
  const heard = outside!.zai.requests.filter(r => roleOf(r) === 'manager').map(r => r.messages[0]!.content!)
  expect(heard.length).toBeGreaterThan(1)
  expect(heard.filter(t => !t.startsWith('You write.\nShort.'))).toEqual([])
})

test('two pages change one agent: the second keeps its text, and both ways out work', async ({ page, site, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await signIn(page, site)
  const id = await make(page)
  const other = await context.newPage()
  await edit(page, id)
  await edit(other, id)
  await field(other, 'Instructions').fill('From the other page.')
  await button(other, 'Save').click()
  await expect(button(other, 'Edit')).toBeVisible()

  await field(page, 'Instructions').fill('From this page.')
  await button(page, 'Save').click()
  const conflict = page.locator('[data-conflict]')
  await expect(conflict).toContainText('This agent was changed in the meantime. Everything you typed is still here.')
  await expect(field(page, 'Instructions')).toHaveValue('From this page.')
  // Not in silence, and not at the second try either.
  await button(page, 'Save').click()
  await expect(conflict).toBeVisible()
  expect(await detail(page, 'Copywriter')).toMatchObject({ version: 2, prompt: 'From the other page.' })
  await button(page, 'Copy my text').click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('From this page.')

  await button(page, 'Load the new version').click()
  await expect(button(page, 'Cancel').last()).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(field(page, 'Instructions')).toHaveValue('From this page.')
  await button(page, 'Load the new version').click()
  await button(page, 'Load it').click()
  await expect(field(page, 'Instructions')).toHaveValue('From the other page.')
  await expect(conflict).toHaveCount(0)
  await field(page, 'Instructions').fill('Both together.')
  await button(page, 'Save').click()
  await expect(other.locator('[data-name=Instructions]')).toContainText('Both together.')
  expect(await detail(page, 'Copywriter')).toMatchObject({ version: 3, prompt: 'Both together.' })
})

test('pause, end the pause and remove, and what the Coordinator and the Designer do not have', async ({ page, site, context }) => {
  await signIn(page, site)
  await saveProvider(page)
  const id = await make(page)
  const other = await context.newPage()
  await other.goto('/company')
  await expect(row(other, 'Copywriter')).toContainText('Free for work')
  await page.goto(`/company/${id}`)
  await more(page, 'Pause')
  await expect(page.locator('[data-paused]')).toContainText('Paused. It gets no new work. What it has already goes on.')
  await expect(page.locator('[data-more]')).toBeFocused()
  await expect(row(other, 'Copywriter')).toContainText('Paused')
  await button(page, 'End the pause').click()
  await expect(page.locator('[data-paused]')).toHaveCount(0)
  await expect(page.locator('[data-more]')).toBeFocused()
  await expect(row(other, 'Copywriter')).toContainText('Free for work')
  await more(page, 'Pause')
  await more(page, 'End the pause')
  await expect(page.locator('[data-paused]')).toHaveCount(0)

  // The model and the plugins count at once, and the pages of Settings and of the plugin know it.
  const models = await api<{ models: { id: string, name: string }[] } & { asOf: string }>(page, '/api/models')
  await page.getByLabel('Model of Copywriter').selectOption(models.models[0]!.id)
  await expect.poll(async () => (await named(page, 'Copywriter')).model).toEqual({ name: 'GLM-5.4', own: true })
  await page.getByRole('switch', { name: 'Let the Copywriter use Web search' }).click()
  await expect(page.locator('[data-tools] li')).toHaveCount(7)
  await expect(row(other, 'Copywriter').locator('[data-tools]')).toContainText('web_search')

  const watcher = await context.newPage()
  await watcher.goto(`/company/${id}`)
  await expect(watcher.locator('main h1')).toHaveText('Copywriter')
  await more(page, 'Remove')
  await expect(button(page, 'Cancel')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('[data-more]')).toBeFocused()
  await more(page, 'Remove')
  await button(page, 'Remove').click()
  await expect(page).toHaveURL(/\/company$/)
  await expect(page.locator('main h2').first()).toBeFocused()
  await expect(row(page, 'Copywriter')).toHaveCount(0)
  await expect(row(other, 'Copywriter')).toHaveCount(0)
  await expect(watcher.locator('[data-not-found]')).toContainText('There is no such agent.')
  await watcher.getByRole('link', { name: 'Open Company' }).click()
  await expect(watcher).toHaveURL(/\/company$/)

  await page.goto(`/company/${(await named(page, 'Coordinator')).id}`)
  await expect(button(page, 'Edit')).toBeVisible()
  await expect(page.locator('[data-more]')).toHaveCount(0)
  await expect(page.locator('[data-no-plugins]')).toHaveText('The Coordinator works without plugins.')
  await page.goto(`/company/${(await named(page, 'Designer')).id}`)
  await page.locator('[data-more]').click()
  await expect(page.getByRole('menuitem')).toHaveText(['Pause'])
  await expect(page.getByRole('switch')).toHaveCount(0)
})

test('a taken name is said at its field, and a retry after a cut connection makes one agent', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/company/hire')
  await field(page, 'Name').fill('rESEARCHER')
  await button(page, 'Hire').click()
  const says = page.locator('[data-field=name] [role=alert]')
  await expect(says).toHaveText('There is already an agent with the name "Researcher". Choose another name.')
  await expect(field(page, 'Name')).toBeFocused()
  await expect(field(page, 'Name')).toHaveAttribute('aria-invalid', 'true')
  await field(page, 'Name').fill('Speech Writer')
  await expect(says).toHaveCount(0)
  // The server makes it, but its answer gets lost.
  await onNextPost(page, '**/api/agents', async r => { await r.fetch(); await r.abort() })
  await button(page, 'Hire').click()
  await expect(page.getByRole('alert')).toContainText('Your text is still here.')
  await page.reload()
  await expect(field(page, 'Name')).toHaveValue('Speech Writer')
  await button(page, 'Hire').click()
  await expect(page.locator('[data-joined="Speech Writer"]')).toBeVisible()
  expect((await agents(page)).map(a => a.name)).toEqual(['Coordinator', 'Researcher', 'Product Manager', 'Designer', 'Speech Writer'])

  // The same on the profile.
  await edit(page, (await named(page, 'Speech Writer')).id)
  await field(page, 'Name').fill('DESIGNER')
  await button(page, 'Save').click()
  await expect(says).toContainText('already an agent with the name "Designer"')
  await expect(field(page, 'Name')).toBeFocused()
})

test('a copy takes everything along, and gets the next free name', async ({ page, site }) => {
  await signIn(page, site)
  await saveProvider(page)
  const id = await make(page, 'Copywriter', { department: 'Marketing', maxOutputTokens: 9000, limits: { ms: 300_000, tokens: 200_000, micros: 1_500_000 }, plugins: ['web-search'] })
  await make(page, 'copywriter 2')
  const { models } = await api<{ models: { id: string }[] } & { asOf: string }>(page, '/api/models')
  await send(page, '/api/models/choose', { agentId: id, modelId: models[0]!.id })
  await page.goto(`/company/${id}`)
  await more(page, 'Make a copy')
  await expect(field(page, 'Name')).toHaveValue('Copywriter 3')
  await expect(page.locator('[data-review-limits]')).toHaveText('5 min, 200,000 tokens, $1.50')
  await button(page, 'More').click()
  await expect(field(page, 'Longest answer')).toHaveValue('9,000')
  // Another choice asks only when something typed would be lost.
  await page.locator('[data-choice=own]').click()
  await expect(field(page, 'Name')).toHaveValue('')
  await page.getByLabel('The agent to copy').selectOption(id)
  await expect(field(page, 'Name')).toHaveValue('Copywriter 3')
  await field(page, 'Department').fill('Sales')
  await page.locator('[data-choice=template]').click()
  await button(page, 'Keep it').click()
  await expect(field(page, 'Department')).toHaveValue('Sales')
  await button(page, 'Hire').click()
  await expect(page.locator('[data-joined="Copywriter 3"]')).toBeVisible()
  expect(await detail(page, 'Copywriter 3')).toMatchObject({ about: 'Writes texts.', prompt: 'You write.\nShort.', department: 'Sales', maxOutputTokens: 9000, limits: { ms: 300_000, tokens: 200_000, micros: 1_500_000 }, model: { own: true }, plugins: [{ allowed: true }] })
})

test('an old version can be read and taken back, and so can what Corpo wrote', async ({ page, site }) => {
  await signIn(page, site)
  const { id, prompt } = await detail(page, 'Researcher')
  await page.goto(`/company/${id}`)
  await expect(page.locator('[data-version]')).toHaveCount(1)
  await expect(page.locator('[data-version="1"]')).toContainText('Corpo')
  const original = button(page, 'Go back to Corpo\'s original')
  await expect(original).toHaveCount(0)
  await expect(page.getByText('These rules come after your text.')).toBeHidden()
  await button(page, 'What Corpo adds').click()
  await expect(page.locator('[data-added]')).toContainText('These rules come after your text. They cannot be changed.')

  await button(page, 'Edit').click()
  await field(page, 'Instructions').fill('Find three facts.')
  await page.getByRole('combobox', { name: 'Tokens for one task' }).selectOption('own')
  const tokens = page.getByLabel('Its own tokens for one task, in tokens')
  await tokens.fill('10')
  await button(page, 'Save').click()
  await expect(page.locator('[data-field=tokens] [role=alert]')).toHaveText('The smallest is 50,000 tokens.')
  await expect(tokens).toBeFocused()
  await tokens.fill('60,000')
  await button(page, 'Save').click()
  await expect(page.locator('[data-version="2"]')).toContainText('Changed: instructions and limits')
  await expect(page.locator('[data-limit=tokens]')).toHaveText('60,000 tokens')

  await button(page, 'Show version 1').click()
  await expect(page.locator('[data-old-version]')).toContainText(prompt.split('\n')[0]!)
  await expect(page.locator('[data-old-version]').getByRole('textbox')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Show version 1')).toBeFocused()
  await original.click()
  await expect(page.getByRole('dialog')).toContainText('It takes only the instructions and the longest answer that Corpo wrote.')
  await button(page, 'Go back').click()
  await expect(page.locator('[data-version="3"]')).toContainText('Changed: instructions')
  await expect(original).toHaveCount(0)
  expect(await detail(page, 'Researcher')).toMatchObject({ prompt, limits: { tokens: 60_000 } })
  await button(page, 'Go back to version 2').click()
  await expect(button(page, 'Cancel')).toBeFocused()
  await expect(page.getByRole('dialog')).toContainText('It makes a new version')
  await button(page, 'Go back').click()
  await expect(page.locator('[data-version="4"]')).toBeVisible()
  expect(await detail(page, 'Researcher')).toMatchObject({ version: 4, prompt: 'Find three facts.' })
})

test('what is typed survives a reload, and leaving asks first', async ({ page, site }) => {
  await signIn(page, site)
  const id = await make(page)
  // Nothing typed, nothing asked.
  await edit(page, id)
  await page.getByRole('link', { name: 'Back to Company' }).click()
  await expect(page).toHaveURL(/\/company$/)
  await edit(page, id)
  await field(page, 'Instructions').fill('Half a sentence')
  await page.reload()
  await expect(field(page, 'Instructions')).toHaveValue('Half a sentence')
  const kept = () => page.evaluate(() => Object.entries(sessionStorage).filter(([k, v]) => k.startsWith('corpo.typed:') && String(v).includes('Half')).length)
  expect(await kept()).toBe(1)
  await page.getByRole('link', { name: 'Back to Company' }).click()
  await expect(page.getByRole('dialog')).toContainText('Leave without saving?')
  await expect(button(page, 'Stay here')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(new RegExp(id))
  await expect(field(page, 'Instructions')).toHaveValue('Half a sentence')
  await page.getByRole('link', { name: 'Back to Company' }).click()
  await button(page, 'Leave').click()
  await expect(page).toHaveURL(/\/company$/)
  expect(await kept()).toBe(0)
  await edit(page, id)
  await expect(field(page, 'Instructions')).toHaveValue('You write.\nShort.')
  await field(page, 'Instructions').fill('Half again')
  await button(page, 'Cancel').click()
  await expect(button(page, 'Edit')).toBeFocused()
  expect(await kept()).toBe(0)
  await expect(page.locator('[data-name=Instructions]')).toContainText('Short.')

  // The hiring keeps it too.
  await page.goto('/company/hire')
  await page.locator('[data-choice=own]').click()
  await expect(page.locator('[data-missing]')).toHaveText('Give the agent a name.')
  await button(page, 'Hire').click()
  await expect(field(page, 'Name')).toBeFocused()
  await field(page, 'Name').fill('Half an agent')
  await page.reload()
  await expect(field(page, 'Name')).toHaveValue('Half an agent')
  await expect(page.locator('[data-missing]')).toHaveText('Say in one line what it does.')
})

test('hiring and changing with the keyboard alone', async ({ page, site }) => {
  await signIn(page, site)
  /** Presses Tab until this is reached. Every stop on the way must be seen. */
  const hidden: string[] = []
  const tabTo = async (name: string) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab')
      await page.waitForFunction(() => document.getAnimations().every(a => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'))
      const at = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement
        const label = e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent
        const ring = e === document.body || [e, e.parentElement!, ...e.querySelectorAll('span')].some(x => { const s = getComputedStyle(x); return s.outlineStyle !== 'none' || s.boxShadow.replace(/rgba\(0, 0, 0, 0\)[^,]*(, )?/g, '').trim() !== '' && s.boxShadow !== 'none' })
        return { name: (e.getAttribute('aria-label') || label || e.innerText || e.tagName).trim(), ring }
      })
      if (!at.ring) hidden.push(at.name)
      if (at.name === name) return
    }
    throw new Error(`Tab never came to ${name}`)
  }
  await page.goto('/company')
  await page.locator('[data-company]').waitFor()
  await tabTo('Hire an agent')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-choice=template]')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-choice=own]')).toHaveAttribute('aria-pressed', 'true')
  for (const [name, text] of [['Name', 'Night Writer'], ['Department', 'Night'], ['What it does, in one line', 'Writes at night.'], ['Instructions', 'Write one page.']] as const) {
    await tabTo(name)
    await page.keyboard.type(text)
  }
  await tabTo('Web search')
  await page.keyboard.press('Space')
  await tabTo('Hire')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-joined="Night Writer"]')).toBeVisible()
  expect(await detail(page, 'Night Writer')).toMatchObject({ department: 'Night', about: 'Writes at night.', prompt: 'Write one page.', plugins: [{ allowed: true }] })
  await tabTo('Open its profile')
  await page.keyboard.press('Enter')
  await page.locator('[data-profile]').waitFor()
  await tabTo('Edit')
  await page.keyboard.press('Enter')
  await expect(field(page, 'Name')).toBeFocused()
  await tabTo('Instructions')
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Write two pages.')
  await tabTo('Save')
  await page.keyboard.press('Enter')
  await expect(button(page, 'Edit')).toBeFocused()
  await expect(page.locator('[data-name=Instructions]')).toContainText('Write two pages.')
  expect(hidden).toEqual([])
})

test('hostile text in every field stays text, on every page that shows it', async ({ page, site }) => {
  await signIn(page, site)
  const harm = HARM.map(([, html]) => html('http://127.0.0.1:9')).join('\n')
  const name = '<img src=x onerror="window.ran=1">'
  const about = '<script>window.ran=1</script><b>bold</b> <a href="javascript:window.ran=1">x</a>'
  const id = await make(page, name, { about, prompt: harm, department: '<i>Sales</i>' })
  const check = async (what: string) => {
    expect(await page.evaluate(() => [(window as unknown as { ran?: number }).ran, document.querySelectorAll('main :is(script, iframe, object, embed, form[action], img, b, i, meta)').length]), what).toEqual([undefined, 0])
  }
  await page.goto('/company')
  await expect(row(page, 'Coordinator')).toBeVisible()
  await expect(page.locator('main')).toContainText(name)
  await expect(page.locator('main')).toContainText('<i>Sales</i>')
  await check('company')
  await page.goto(`/company?joined=${id}`)
  await expect(page.locator('main h2').first()).toHaveText(`${name} joined`)
  await check('joined')
  await page.goto(`/company/${id}`)
  await expect(page.locator('main h2').first()).toHaveText(name)
  await expect(page.locator('[data-name=About]')).toContainText(about)
  await expect(page.locator('[data-name=Instructions]')).toContainText('<script>top.location=')
  await check('profile')
  await button(page, 'Show version 1').click()
  await expect(page.locator('[data-old-version]')).toContainText(about)
  expect(await page.locator('[data-old-version] :is(script, iframe, img, b, i)').count()).toBe(0)
  await page.keyboard.press('Escape')
  await button(page, 'Edit').click()
  await expect(field(page, 'Instructions')).toHaveValue(harm)
  await check('edit')
  await button(page, 'Cancel').click()
  await more(page, 'Make a copy')
  await expect(field(page, 'Name')).toHaveValue(`${name} 2`)
  await expect(page.locator('[data-review]')).toContainText(name)
  await check('hire')
})

test('without a model the pages say so and lead to the models', async ({ page, site }) => {
  await signIn(page, site)
  const id = await make(page)
  for (const path of ['/company', `/company/${id}`, '/company/hire']) {
    await page.goto(path)
    await page.locator('main').getByRole('link', { name: 'Open AI models' }).click()
    await expect(page).toHaveURL(/\/settings\/models$/)
  }
})

test('an address that nobody has shows that, with the way back', async ({ page, site }) => {
  await signIn(page, site)
  for (const path of ['/company/none', `/company/${'x'.repeat(200)}`]) {
    await page.goto(path)
    await expect(page.locator('[data-not-found]')).toContainText('There is no such agent.')
    await page.getByRole('link', { name: 'Open Company' }).click()
    await expect(page.locator('[data-company]')).toBeVisible()
  }
})
