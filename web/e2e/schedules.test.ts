// The tab "Schedules" of a project: from the main menu to a schedule that runs, and every state of its page.
import type { Page } from '@playwright/test'
import type { LimitsAnswer } from '../../server/src/api-types.ts'
import { makeProject, ready, send } from './support/company.ts'
import { keyboard } from './support/keyboard.ts'
import { look } from './support/look.ts'
import { call, door, plays } from './support/outside.ts'
import { lateRun, makeSchedule, schedulesIn } from './support/schedules.ts'
import { agentId } from './support/skills.ts'
import { LAPTOP, PHONE, api, expect, onNextPost, test, tryNow, typeSignIn } from './support/test.ts'

test.use({ program: 'real', timezoneId: 'Asia/Jakarta' })
const field = (page: Page, name: string) => page.locator(`[data-field=${name}] :is(input, textarea, select)`)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const title = (page: Page) => page.locator('[data-schedule-title]')
const works = plays({ researcher: [call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')] })

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`a schedule from the main menu to its run, its change and its end, on a ${size}`, async ({ page, site, outside }) => {
    test.setTimeout(150_000)
    await page.setViewportSize(viewport)
    const work = door()
    outside!.answer = async r => { await work.wait(); return works(r) }
    const project = await ready(page, site)
    await page.goto('/')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Projects' }).click()
    if (size === 'phone') await page.getByRole('navigation', { name: 'Projects and threads' }).getByRole('link', { name: 'Landing page', exact: true }).click()
    await page.getByRole('navigation', { name: 'Project', exact: true }).getByRole('link', { name: 'Schedules' }).click()
    await expect(page).toHaveURL(new RegExp(`/projects/${project}/schedules$`))
    await expect(page.getByRole('navigation', { name: 'Project', exact: true }).locator('[aria-current=page]')).toHaveText('Schedules')
    await expect(page.locator('[data-list-title]')).toHaveText('No schedule yet')
    await look(page, 'no schedule yet')

    // The form starts with what fits most.
    await page.locator('[data-new]').click()
    await expect(page).toHaveURL(/\/schedules\/new$/)
    await expect(field(page, 'title')).toBeFocused()
    await expect(field(page, 'timeZone')).toHaveValue('Asia/Jakarta')
    await expect(page.locator('[data-field=days] [aria-pressed=true]')).toHaveCount(7)
    await expect(page.locator('[data-field=minutes] [data-number]')).toHaveText('10 min')
    await expect(field(page, 'money')).toHaveValue('0.50')
    await expect(field(page, 'agentId').locator('option')).toHaveText(['Choose an agent', 'Researcher', 'Product Manager'])
    await button(page, 'Save').click()
    await expect(page.locator('[role=alert]')).toHaveText('Give the schedule a title.')
    await expect(field(page, 'title')).toBeFocused()
    await field(page, 'title').fill('Morning news')
    await field(page, 'agentId').selectOption({ label: 'Researcher' })
    await field(page, 'instructions').fill('Write what is new.')
    await field(page, 'time').fill('06:00')
    await field(page, 'money').fill('much')
    await button(page, 'Save').click()
    await expect(page.locator('[data-field=money] [role=alert]')).toHaveText('Type an amount in dollars, such as 1.50.')
    await expect(field(page, 'money')).toBeFocused()
    await look(page, 'the form with an error')
    await field(page, 'money').fill('0.40')

    // The server fails, and everything typed stays, also after a reload.
    await onNextPost(page, '**/schedules', r => r.abort())
    await button(page, 'Save').click()
    await expect(page.locator('[data-edit-bar] [role=alert]')).toContainText('Not saved. Your text is still here.')
    await expect(button(page, 'Try again')).toBeFocused()
    await expect(field(page, 'instructions')).toHaveValue('Write what is new.')
    await page.reload()
    await expect(field(page, 'title')).toHaveValue('Morning news')
    await expect(field(page, 'money')).toHaveValue('0.40')
    await button(page, 'Save').click()

    // It is off, and the page says what to do and what it can cost.
    await expect(title(page)).toHaveText('Morning news')
    await expect(title(page)).toBeFocused()
    await expect(page.locator('[data-name=About]')).toContainText('Every day at 06:00, Asia/Jakarta')
    await expect(page.locator('[data-switch-row]')).toContainText('Off. Nothing starts until you switch it on.')
    await expect(page.locator('[data-month-before]')).toHaveText('Costs at most $12.00 a month')
    await expect(page.locator('[data-month="Limit of a day"]')).toHaveText('$5.00')
    await look(page, 'a schedule that is off')
    await page.getByRole('switch').click()
    await expect(page.locator('[data-next]')).toHaveText(/06:00$/)
    await expect(page.locator('[data-month-before]')).toHaveCount(0)
    await expect(page.getByRole('switch')).toBeFocused()

    // Run now, with its time going on, and the way into its thread and back.
    await page.locator('[data-run-now]').click()
    const run = page.locator('[data-run]')
    await expect(run).toContainText(/By hand.*Started with Run now.*Working/s)
    await expect(run.getByRole('link')).toBeFocused()
    await expect(page.locator('[data-run-now]')).toBeDisabled()
    await look(page, 'a schedule that runs')
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-panel]').getByRole('heading', { name: 'Morning news' })).toBeVisible()
    await page.goBack()
    work.open()
    await expect(run).toHaveAttribute('data-run', 'done')
    await expect(page.locator('[data-run-cost]')).toHaveText(/^\$0\.\d+$/)
    await expect(page.locator('[data-month=Expected]')).toHaveText(/^\$/)

    // A change keeps it on and moves the next start.
    await page.locator('[data-edit]').click()
    await expect(field(page, 'title')).toBeFocused()
    await field(page, 'time').fill('07:45')
    for (const day of ['Saturday', 'Sunday']) await button(page, day).click()
    await button(page, 'Save').click()
    await expect(page.locator('[data-name=About]')).toContainText('Monday to Friday at 07:45')
    await expect(page.locator('[data-edit]')).toBeFocused()
    await expect(page.locator('[data-next]')).toHaveText(/07:45$/)
    // Leaving asks first.
    await page.locator('[data-edit]').click()
    await field(page, 'title').fill('Something else')
    await page.locator('[data-back]').click()
    await expect(page.getByRole('dialog')).toContainText('Leave without saving?')
    await button(page, 'Stay here').click()
    await expect(field(page, 'title')).toHaveValue('Something else')
    await button(page, 'Cancel').click()
    await button(page, 'Leave').click()
    await expect(title(page)).toHaveText('Morning news')
    await page.locator('[data-edit]').click()
    await expect(field(page, 'title')).toHaveValue('Morning news')
    await button(page, 'Cancel').click()

    await page.locator('[data-back]').click()
    await expect(page.locator('[data-list-title]')).toBeFocused()
    await expect(page.locator('[data-schedule-row]')).toContainText(/Morning news.*Monday to Friday at 07:45/s)
    await look(page, 'the list of schedules')
    await page.locator('[data-schedule-row] a').click()
    const remove = async () => { await page.locator('[data-more]').click(); await page.getByRole('menuitem', { name: 'Remove' }).click() }
    await remove()
    await expect(page.getByRole('dialog')).toContainText('Remove Morning news?')
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Cancel' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-more]')).toBeFocused()
    await remove()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await expect(page.locator('[data-list-title]')).toHaveText('No schedule yet')
    await expect(page.locator('[data-list-title]')).toBeFocused()
    expect(await schedulesIn(page, project)).toEqual([])
  })

  test(`somebody else saved first: the text stays, and both ways out work, on a ${size}`, async ({ page, site, context }) => {
    await page.setViewportSize(viewport)
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const project = await ready(page, site)
    const id = await makeSchedule(page, project)
    await page.goto(`/projects/${project}/schedules/${id}?edit=1`)
    await field(page, 'instructions').fill('From this page.')
    const [{ version, agentId, title, time, days, timeZone, limits }] = await schedulesIn(page, project) as [Awaited<ReturnType<typeof schedulesIn>>[number]]
    await send(page, `/api/schedules/${id}`, { basedOn: version, agentId, title, time, days, timeZone, limits, instructions: 'From the other page.' })
    // This page has heard of the new version. That must not make the old text count as a change of it.
    await expect.poll(async () => (await schedulesIn(page, project))[0]!.version).toBe(2)
    await page.waitForTimeout(500)
    await button(page, 'Save').click()
    const conflict = page.locator('[data-conflict]')
    await expect(conflict).toContainText('This schedule was changed in the meantime. Everything you typed is still here.')
    await expect(button(page, 'Copy my text')).toBeFocused()
    await expect(field(page, 'instructions')).toHaveValue('From this page.')
    await look(page, 'the form after a change elsewhere')
    await button(page, 'Save').click()
    await expect(conflict).toBeVisible()
    expect((await schedulesIn(page, project))[0]).toMatchObject({ version: 2, instructions: 'From the other page.' })
    await button(page, 'Copy my text').click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Instructions:\nFrom this page.')
    await button(page, 'Load the new version').click()
    await button(page, 'Load it').click()
    await expect(field(page, 'instructions')).toHaveValue('From the other page.')
    await expect(conflict).toHaveCount(0)
    await field(page, 'instructions').fill('Both together.')
    await button(page, 'Save').click()
    await expect(page.locator('[data-name=Instructions]')).toContainText('Both together.')
    expect((await schedulesIn(page, project))[0]).toMatchObject({ version: 3, instructions: 'Both together.' })
  })
}

test('the text of the form waits for the next sign-in', async ({ page, site }) => {
  const project = await ready(page, site)
  await page.goto(`/projects/${project}/schedules/new`)
  await field(page, 'title').fill('Half a thought')
  await field(page, 'agentId').selectOption({ label: 'Researcher' })
  await field(page, 'instructions').fill('x')
  await page.context().clearCookies()
  // The page can notice it before the click, when it loads something by itself. Then it is at the sign-in already.
  await button(page, 'Save').click({ timeout: 5000 }).catch(() => {})
  await expect(page).toHaveURL(/\/sign-in\?/)
  await typeSignIn(page, site)
  await expect(field(page, 'title')).toHaveValue('Half a thought')
  await expect(field(page, 'instructions')).toHaveValue('x')
})

test('an agent that is paused or gone, a late start, a day left out, and no price', async ({ page, site, outside }) => {
  outside!.answer = works
  const project = await ready(page, site)
  const hired = (await send<{ agentId: string }>(page, '/api/agents', { name: 'Editor', about: 'Writes.', prompt: 'Write.', department: '', modelId: null, plugins: [], limits: { ms: null, tokens: null, micros: null } })).agentId
  const id = await makeSchedule(page, project, { agentId: hired })
  await page.goto(`/projects/${project}/schedules/${id}`)
  await expect(page.locator('[data-run-now]')).toBeEnabled()
  await send(page, `/api/agents/${hired}/pause`, { paused: true })
  await expect(page.locator('[data-agent-paused]')).toContainText('Nothing starts until you end the pause of Editor.')
  await expect(page.locator('[data-run-now]')).toBeDisabled()
  await look(page, 'a schedule with a paused agent')
  await page.getByRole('link', { name: 'Open the agent' }).click()
  await button(page, 'End the pause').click()
  await page.goBack()
  await expect(page.locator('[data-agent-paused]')).toHaveCount(0)
  await send(page, `/api/agents/${hired}/remove`)
  await expect(page.locator('[data-no-agent]')).toContainText('Its agent was removed')
  await expect(page.locator('[data-run-now]')).toBeDisabled()
  await look(page, 'a schedule without an agent')
  await button(page, 'Choose an agent').click()
  await expect(field(page, 'agentId')).toHaveValue('')
  await field(page, 'agentId').selectOption({ label: 'Researcher' })
  await button(page, 'Save').click()
  await expect(page.locator('[data-no-agent]')).toHaveCount(0)

  await page.locator('[data-run-now]').click()
  await expect(page.locator('[data-run=done]')).toBeVisible()
  await lateRun(site, id, 130)
  await tryNow(page)
  await expect(page.locator('[data-run=done]')).toContainText(/Mon,? 28 Dec.*Started 2 h 10 min late, because Corpo was not running/s)

  const { models: [model] } = await api<{ models: { id: string, providerId: string, model: string, name: string, contextTokens: number, maxOutputTokens: number, effort: string | null, extra: string, promptCache: boolean }[] } & { asOf: string }>(page, '/api/models')
  const { id: modelId, model: of, name, contextTokens, maxOutputTokens, effort, extra, promptCache } = model!
  await send(page, `/api/models/${modelId}`, { model: { model: of, name, contextTokens, maxOutputTokens, effort, extra, promptCache, price: null } })
  await expect(page.locator('[data-month-before]')).toHaveText('The cost of a month is not known')
  await expect(page.locator('[data-month=Highest]')).toHaveText('Not known')
  await expect(page.locator('[data-month=Expected]')).toHaveText('Not known')
  await send(page, '/api/limits', { limits: { dayMicros: 7_000_000 } })
  await expect(page.locator('[data-month="Limit of a day"]')).toHaveText('$7.00')
  expect((await api<LimitsAnswer>(page, '/api/limits')).limits.dayMicros).toBe(7_000_000)
})

test('the addresses of the schedules are no threads, and wrong ones lead back', async ({ page, site }) => {
  const project = await ready(page, site)
  const id = await makeSchedule(page, project)
  const at = `/projects/${project}/schedules`
  for (const [path, mode] of [[at, 'list'], [`${at}/new`, 'new'], [`${at}/${id}`, 'one'], [`${at}/${id}?edit=1`, 'edit'], [`${at}/none`, 'missing']] as const) {
    await page.goto(path)
    await expect(page.locator(`[data-schedules=${mode}]`), path).toBeVisible()
    await expect(page.locator('[data-panel]'), path).toHaveCount(0)
  }
  await page.getByRole('link', { name: 'Open the schedules' }).click()
  await expect(page.locator('[data-schedule-row]')).toHaveCount(1)
  await page.goto('/projects/none/schedules')
  await expect(page.locator('[data-not-found]')).toContainText('There is no such project.')
})

test('the longest texts stay inside at every width', async ({ page, site }) => {
  test.setTimeout(150_000)
  const long = (n: number) => 'Donaudampfschifffahrt'.repeat(200).slice(0, n)
  await ready(page, site)
  const project = await makeProject(page, long(100))
  const { agentId: agent } = await send<{ agentId: string }>(page, '/api/agents', { name: long(60), about: 'Writes.', prompt: 'Write.', department: '', modelId: null, plugins: [], limits: { ms: null, tokens: null, micros: null } })
  const id = await makeSchedule(page, project, { agentId: agent, title: long(120), instructions: long(900) })
  await send(page, `/api/schedules/${id}/switch`, { on: true })
  for (const width of [390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const path of ['', `/${id}`, `/${id}?edit=1`, '/new']) {
      await page.goto(`/projects/${project}/schedules${path}`)
      await page.locator('[data-schedules] h2, [data-schedules] form').first().waitFor()
      await look(page, `long schedules${path && (path.includes('edit') ? ' edit' : path === '/new' ? ' new' : ' one')}`)
    }
  }
})

test('the whole way works with the keyboard alone, and the focus can be seen', async ({ page, site, outside }) => {
  outside!.answer = works
  const project = await ready(page, site)
  await page.goto(`/projects/${project}/schedules`)
  const { hidden, tabTo } = keyboard(page)
  await tabTo('New schedule')
  await page.keyboard.press('Enter')
  await expect(field(page, 'title')).toBeFocused()
  await page.keyboard.type('Keys')
  await tabTo('Agent')
  await page.keyboard.type('Researcher')
  await tabTo('Instructions')
  await page.keyboard.type('Write a.md.')
  await tabTo('Sunday')
  await page.keyboard.press('Space')
  await tabTo('Save')
  await page.keyboard.press('Enter')
  await expect(title(page)).toBeFocused()
  await expect(page.locator('[data-name=About]')).toContainText('Monday to Saturday')
  await tabTo('Start Keys at its time')
  await page.keyboard.press('Space')
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  // The button inside the time field draws its focus itself, which no script can see.
  expect(hidden.filter(x => x !== 'Time')).toEqual([])
  expect((await schedulesIn(page, project))[0]).toMatchObject({ on: true, agentId: await agentId(page, 'Researcher') })
})
