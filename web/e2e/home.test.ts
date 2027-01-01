// The start page: what needs the owner, who works and what is finished, always from the main menu.
import type { Page } from '@playwright/test'
import type { HomeAnswer } from '../../server/src/api-types.ts'
import { makeProject, ready, saveKeys, send } from './support/company.ts'
import { look } from './support/look.ts'
import { call, door, plays, roleOf, story } from './support/outside.ts'
import { badDays, makeSchedule } from './support/schedules.ts'
import { FIRST, LAPTOP, PHONE, SECOND, api, expect, onNextPost, signIn, test, threadOf, tryNow, untilState } from './support/test.ts'

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const part = (page: Page, name: string) => page.locator(`[data-home] [data-name="${name}"]`)
const home = (page: Page) => api<HomeAnswer>(page, '/api/home')

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })

    test.describe(() => {
      test.use({ hold: 1 })
      test('a run works there, then its question is answered there, and the result lands there', async ({ page, site }) => {
        await signIn(page, site)
        await expect(page).toHaveURL(/\/$/)
        await expect(page).toHaveTitle('Home - Corpo')
        await expect(menu(page).getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page')
        await expect(menu(page).locator('a[href="/"], a[href="/needs"]').last()).toContainText('Needs you')
        await expect(part(page, 'Needs you').getByRole('heading')).toHaveText('Nothing needs you right now')
        await expect(part(page, 'Live runs').locator('[data-live-run]')).toHaveCount(1)
        await expect(part(page, 'Live runs')).toContainText('Researcher')
        await expect(part(page, 'Finished')).toContainText('Nothing is finished yet. Results of your agents land here.')
        await look(page, 'Home with a live run')
        // The clock of the run goes on.
        const clock = part(page, 'Live runs').locator('td.num').first()
        const before = await clock.innerText()
        await expect.poll(() => clock.innerText()).not.toBe(before)

        site.go()
        await expect(part(page, 'Needs you').getByRole('heading').first()).toHaveText('One question for you')
        await expect(part(page, 'Live runs')).toContainText('Nobody is working.')
        await expect(part(page, 'Finished').locator('[data-finished]')).toHaveCount(1)
        await expect(part(page, 'Finished')).toContainText(FIRST)
        await expect(page.locator('[data-count]')).toHaveText('1 open')
        expect(await page.locator('[data-home] [data-name]').evaluateAll(all => all.map(e => (e as HTMLElement).dataset.name))).toEqual(['Needs you', 'Live runs', 'Finished'])
        await look(page, 'Home with a question')

        await page.getByRole('button', { name: 'Developers' }).focus()
        await page.keyboard.press('Enter')
        await expect(page.locator('#needs')).toHaveText('Nothing needs you right now')
        await expect(page.locator('#needs')).toBeFocused()
        await expect(page.locator('[data-count]')).toHaveCount(0)
        await expect(part(page, 'Finished').locator('[data-finished]').first()).toContainText(SECOND)
        await part(page, 'Finished').getByRole('link', { name: SECOND }).click()
        await expect(page).toHaveURL(new RegExp(`${(await threadOf(page, SECOND)).path}$`))
        if (size === 'phone') return
        await page.getByRole('link', { name: 'Corpo, start page' }).click()
        await expect(part(page, 'Finished').getByRole('link', { name: 'docs/comparison.md' })).toBeVisible()
      })
    })

    test.describe(() => {
      test.use({ program: 'real' })
      test('a new company starts there: the provider, the first project, several questions', async ({ page, site, outside }) => {
        outside!.answer = plays({ researcher: [call('ask_owner', { question: 'Which colour?', choices: ['Red', 'Blue'] }), call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')] })
        await signIn(page, site)
        await expect(page.locator('[data-add-key]')).toBeVisible()
        await expect(page.locator('[data-no-projects]')).toContainText('There are no projects yet')
        for (const words of ['Nothing needs you right now', 'Nobody is working.', 'Nothing is finished yet.']) await expect(page.locator('[data-home]')).toContainText(words)
        await look(page, 'Home of a new company')
        await page.locator('[data-no-projects]').getByRole('link', { name: 'New project' }).click()
        await expect(page).toHaveURL(/\/projects\/new$/)

        await saveKeys(page)
        const one = await makeProject(page)
        for (const title of ['First', 'Second']) await send(page, `/api/schedules/${await makeSchedule(page, one, { title })}/run`)
        await page.goto('/')
        await expect(page.locator('[data-add-key], [data-no-projects]')).toHaveCount(0)
        await expect(page.locator('#needs')).toHaveText('2 questions for you')
        // Another page answers one of them first.
        const [q] = (await home(page)).questions
        await page.route('**/api/home', r => r.abort())
        await onNextPost(page, `**/api/questions/${q!.id}/answer`, async r => {
          await send(page, `/api/questions/${q!.id}/answer`, { answer: 'Red' })
          await r.continue()
        })
        await page.locator(`[data-need="${q!.id}"]`).getByRole('button', { name: 'Blue' }).click()
        await expect(page.locator('[data-late]')).toContainText('This was already answered: Which colour?')
        await page.unroute('**/api/home')
        await expect(page.locator('#needs')).toHaveText('One question for you')
      })

      test('a paused schedule counts there, on Needs you and in the menu, once', async ({ page, site }) => {
        const project = await ready(page, site)
        const id = await makeSchedule(page, project, { title: 'Daily news' })
        await send(page, `/api/schedules/${id}/switch`, { on: true })
        await page.goto('/')
        await expect(page.locator('#needs')).toHaveText('Nothing needs you right now')
        await badDays(site, id)
        await tryNow(page)
        await expect(page.locator('#needs')).toHaveText('One thing needs you')
        await expect(page.locator('[data-count]')).toHaveText('1 open')
        await expect(page.locator('[data-paused-card]')).toHaveCount(1)
        await look(page, 'Home with a paused schedule')
        await menu(page).getByRole('link', { name: 'Needs you' }).click()
        await expect(page).toHaveTitle('(1) Needs you - Corpo')
        await expect(page.locator('[data-nothing]')).toHaveCount(0)
        await expect(page.locator('[data-paused-card]')).toContainText(/Daily news is paused.*Landing page/s)
        await look(page, 'Needs you with a paused schedule')
        await page.getByRole('link', { name: 'See what went wrong' }).click()
        await expect(page.locator('[data-schedule-title]')).toBeFocused()
        await expect(page.locator('[data-paused]')).toContainText('Corpo paused it today')
        await expect(page.locator('[data-run="not started"]')).toHaveCount(3)
        await look(page, 'paused schedule')
        await page.getByRole('switch').click()
        await expect(page.locator('[data-paused]')).toHaveCount(0)
        await expect(page.getByRole('switch')).toBeFocused()
        await expect(page.locator('[data-next]')).toBeVisible()
        expect((await home(page)).paused).toEqual([])
        await page.goto('/')
        await expect(page.locator('#needs')).toHaveText('Nothing needs you right now')
        await expect(page.locator('[data-count]')).toHaveCount(0)
      })
    })
  })
}

test.describe(() => {
  test.use({ program: 'real' })
  test('several live runs of two projects, and finished work has what a schedule started', async ({ page, site, outside }) => {
    const work = door()
    outside!.answer = async r => {
      if (roleOf(r) === 'researcher' && r.messages[1]!.content!.includes('Wait')) await work.wait()
      return plays({ researcher: [call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')] })(r)
    }
    const one = await ready(page, site)
    const two = await makeProject(page, 'Another project')
    await send(page, `/api/schedules/${await makeSchedule(page, one, { title: 'Quick' })}/run`)
    await untilState(page, 'Quick', 'done')
    for (const [project, title] of [[one, 'Slow one'], [two, 'Slow two']] as const) await send(page, `/api/schedules/${await makeSchedule(page, project, { title, instructions: 'Wait' })}/run`)
    await page.goto('/projects/new')
    await menu(page).getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page.locator('[data-live-run]')).toHaveCount(2)
    await expect(page.locator('[data-finished]')).toHaveText(/Quick.*a\.md.*Landing page/s)
    for (const width of [390, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await look(page, 'Home with two live runs')
    }
    work.open()
    await expect(page.locator('[data-finished]')).toHaveCount(3)
    await expect(page.locator('[data-finished]').filter({ hasText: 'Another project' })).toHaveCount(1)
  })
})

test('while the server is away Home says so, and comes by itself', async ({ page, site }) => {
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  let away = true
  await page.route('**/api/home', r => away ? r.abort() : r.continue())
  await page.goto('/')
  await expect(page.locator('main [data-loading]')).toContainText('The server cannot be reached.')
  away = false
  await page.getByRole('button', { name: 'Try again' }).click({ timeout: 2000 }).catch(() => {})
  await expect(page.locator('#needs')).toHaveText('One question for you')
  await site.stop('SIGKILL')
  await expect(page.locator('[data-offline]')).toBeVisible()
  await expect(page.locator('#needs')).toHaveText('One question for you')
  await site.start()
  await tryNow(page)
  await expect(page.locator('[data-offline]')).toHaveCount(0)
})

// The route of Home needs a story with the coordinator too: its question leads to the chat.
test.describe(() => {
  test.use({ program: 'real' })
  test('a question of the coordinator can be answered on Home', async ({ page, site, outside }) => {
    let asked = false
    outside!.answer = r => {
      if (roleOf(r) !== 'coordinator') return story(r)
      if (asked) return plays({ coordinator: [call('finish', { message: 'x' }), call('finish', { message: 'Noted.' })] })(r)
      asked = true
      return call('ask_owner', { question: 'For which country?', choices: ['Indonesia', 'Germany'] })
    }
    const id = await ready(page, site)
    await send(page, `/api/projects/${id}/posts`, { text: 'Write about the prices' })
    await page.goto('/')
    await expect(page.locator('[data-need]').getByRole('link', { name: 'Project chat' })).toHaveAttribute('href', `/projects/${id}`)
    await page.getByRole('button', { name: 'Indonesia' }).click()
    await expect(page.locator('#needs')).toHaveText('Nothing needs you right now')
    // A turn of the coordinator is no run and no result.
    await expect(page.locator('[data-live-run], [data-finished]')).toHaveCount(0)
  })
})
