// The start page: everything in Corpo at one look, always from the main menu.
import type { Page } from '@playwright/test'
import type { HomeAnswer } from '../../server/src/api-types.ts'
import { makeProject, ready, removeModelKey, saveKeys, send } from './support/company.ts'
import { designStory, test as withCamera, untilAsked, WHICH } from './support/design.ts'
import { answerWith, card, cutTexts, dayWord, homeOf, largeHome, n, numbersAreRight, oldWork, ownStream, row, tell } from './support/home.ts'
import { look } from './support/look.ts'
import { call, door, plays, roleOf, story } from './support/outside.ts'
import { badDays, makeSchedule } from './support/schedules.ts'
import { agentId } from './support/skills.ts'
import { FIRST, LAPTOP, PHONE, SECOND, expect, onNextPost, signIn, test, threadOf, tryNow, untilState } from './support/test.ts'

const ZONE = 'Asia/Jakarta'
test.use({ timezoneId: ZONE })
const menu = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const toHome = (page: Page) => menu(page).getByRole('link', { name: 'Home', exact: true }).click()
const title = (page: Page) => page.locator('[data-name=Home] h1')
const quiet = (page: Page) => card(page, 'quiet')
const pause = (page: Page, ms: number) => page.evaluate(t => new Promise(done => setTimeout(done, t)), ms)
const scrolled = (page: Page) => page.evaluate(() => document.querySelector('[data-home]')!.scrollTop)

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
        await expect(quiet(page)).toHaveText('Nothing needs you')
        await expect(card(page, 'needs')).toHaveCount(0)
        await expect(card(page, 'live').locator('[data-row]')).toHaveCount(1)
        await expect(card(page, 'live')).toContainText('Researcher')
        await expect(card(page, 'recent')).toHaveCount(0)
        await expect(n(page, 'young')).toHaveText('0 finished tasks')
        await numbersAreRight(page, ZONE)
        await look(page, 'Home with a live run')
        // The clock of the run goes on.
        const clock = card(page, 'live').locator('[data-n$=".time"]')
        const before = await clock.innerText()
        await expect.poll(() => clock.innerText()).not.toBe(before)

        site.go()
        await expect(page.locator('#needs')).toHaveText('1 thing needs you')
        await expect(quiet(page)).toHaveText('Nobody is working')
        await expect(card(page, 'live')).toHaveCount(0)
        await expect(card(page, 'recent').locator('[data-row]')).toHaveCount(1)
        await expect(card(page, 'recent')).toContainText(FIRST)
        await expect(page.locator('[data-count]')).toHaveText('1 open')
        await numbersAreRight(page, ZONE)
        await look(page, 'Home with a question')

        await page.getByRole('button', { name: 'Developers' }).focus()
        await page.keyboard.press('Enter')
        await expect(card(page, 'needs')).toHaveCount(0)
        await expect(title(page)).toBeFocused()
        await expect(page.locator('[data-count]')).toHaveCount(0)
        await expect(card(page, 'recent').locator('[data-row]').first()).toContainText(SECOND)
        await numbersAreRight(page, ZONE)
        await card(page, 'recent').getByRole('link', { name: SECOND }).click()
        await expect(page).toHaveURL(new RegExp(`${(await threadOf(page, SECOND)).path}$`))
        if (size === 'phone') return
        await page.getByRole('link', { name: 'Corpo, start page' }).click()
        await expect(card(page, 'recent').getByRole('link', { name: 'comparison.md' })).toBeVisible()
      })
    })

    test('every number, table and bar is the one of the server, also after an answer', async ({ page, site }) => {
      await signIn(page, site)
      await untilState(page, SECOND, 'needs_you')
      await oldWork(site)
      await tryNow(page)
      await expect(page.locator('[data-offline]')).toHaveCount(0)
      await page.goto('/projects')
      await page.goto('/')
      await expect(card(page, 'spending').locator('[data-chart] [data-day]')).toHaveCount(14)
      await numbersAreRight(page, ZONE)
      const d = await homeOf(page)
      // The sample has something to count.
      expect([d.finished.count, d.stopped.count, d.stopped.before]).toEqual([5, 1, 1])
      await expect(n(page, 'finished.value')).toHaveText('5')
      await look(page, 'Home with three weeks of work')
      expect(await cutTexts(page)).toEqual([])

      await card(page, 'needs').getByRole('button', { name: 'Developers' }).click()
      await expect(n(page, 'finished.value')).toHaveText('6')
      await numbersAreRight(page, ZONE)
    })

    test('the chart with the keyboard: each day says its date and its value', async ({ page, site }) => {
      await signIn(page, site)
      await untilState(page, SECOND, 'needs_you')
      await oldWork(site)
      await tryNow(page)
      await page.goto('/')
      const { spent } = await homeOf(page)
      const days = page.locator('[data-chart] [data-day]')
      const at = (i: number) => page.locator(`[data-day="${spent.days[i]!.day}"]`)
      const says = async (i: number) => {
        const { day, micros } = spent.days[i]!
        const value = micros > 0 && micros < 5000 ? 'under $0.01' : `$${(micros / 1e6).toFixed(2)}`
        await expect(at(i)).toBeFocused()
        await expect(at(i)).toHaveAttribute('aria-label', `${dayWord(day)}: ${value}`)
        await expect(page.locator('[data-tip]')).toHaveText(`${dayWord(day)} ${value}`)
      }
      await expect(days).toHaveCount(14)
      // One stop for Tab: from the link of the card to today, and then out of the chart.
      await expect(page.locator('[data-chart] [tabindex="0"]')).toHaveCount(1)
      await card(page, 'spending').getByRole('link', { name: 'All 30 days' }).focus()
      await page.keyboard.press('Tab')
      for (let i = 13; i >= 0; i--) {
        await says(i)
        await page.keyboard.press('ArrowLeft')
      }
      await says(0)
      await page.keyboard.press('End')
      await says(13)
      await page.keyboard.press('Home')
      await says(0)
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-tip]')).toHaveCount(0)
      await at(4).hover()
      await expect(page.locator('[data-tip]')).toContainText(dayWord(spent.days[4]!.day))
    })

    test.describe(() => {
      test.use({ program: 'real' })
      test('a new company starts there: the provider, the first project, several questions', async ({ page, site, outside }) => {
        outside!.answer = plays({ researcher: [call('ask_owner', { question: 'Which colour?', choices: ['Red', 'Blue'] }), call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')] })
        await signIn(page, site)
        await expect(page.locator('[data-step]')).toHaveCount(3)
        await expect(page.locator('[aria-current=step]')).toContainText('Add an AI provider')
        await expect(page.locator('[data-add-key]')).toHaveCount(0)
        await expect(card(page, 'ready').locator('li')).toHaveCount(4)
        // No number stands there while there is nothing to count.
        await expect(page.locator('[data-numbers], [data-card=spending]')).toHaveCount(0)
        await look(page, 'Home of a new company')
        await page.locator('[data-step="1"]').getByRole('link', { name: 'Open AI models' }).click()
        await expect(page).toHaveURL(/\/settings\/models$/)
        await page.goBack()
        await saveKeys(page)
        await expect(page.locator('[aria-current=step]')).toContainText('Make your first project')
        await expect(page.locator('[data-step="1"]').getByLabel('Done')).toBeVisible()
        await look(page, 'Home with a provider and no project')
        await page.locator('[data-step="2"]').getByRole('link', { name: 'New project' }).click()
        await expect(page).toHaveURL(/\/projects\/new$/)

        const one = await makeProject(page)
        for (const title of ['First', 'Second']) await send(page, `/api/schedules/${await makeSchedule(page, one, { title })}/run`)
        await page.goto('/')
        await expect(page.locator('[data-step]')).toHaveCount(0)
        await expect(page.locator('#needs')).toHaveText('2 things need you')
        await expect(page.locator('[data-need]')).toHaveCount(2)
        // Another page answers one of them first.
        const { questions: [q, other] } = await homeOf(page)
        const answerFirst = (id: string) => onNextPost(page, `**/api/questions/${id}/answer`, async r => {
          await send(page, `/api/questions/${id}/answer`, { answer: 'Red' })
          await r.continue()
        })
        await page.route('**/api/home', r => r.abort())
        await answerFirst(q!.id)
        await page.locator(`[data-need="${q!.id}"]`).getByRole('button', { name: 'Blue' }).click()
        await expect(page.locator('[data-late]')).toContainText('This was already answered: Which colour?')
        await page.unroute('**/api/home')
        await expect(page.locator('#needs')).toHaveText('1 thing needs you')
        // The last one too: its card goes, and the page still says what happened.
        await answerFirst(other!.id)
        await page.locator(`[data-need="${other!.id}"]`).getByRole('button', { name: 'Blue' }).click()
        await expect(card(page, 'needs')).toHaveCount(0)
        await expect(page.locator('[data-late] p')).toHaveCount(2)
        await expect(title(page)).toBeFocused()
      })

      test('after an answer the focus is on the next question, and an own answer opens with a button', async ({ page, site, outside }) => {
        outside!.answer = plays({ researcher: [call('ask_owner', { question: 'Which colour?', choices: ['Red', 'Blue'] }), call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')] })
        const one = await ready(page, site)
        for (const title of ['Paint the sign', 'Paint the door']) await send(page, `/api/schedules/${await makeSchedule(page, one, { title })}/run`)
        await page.goto('/')
        await expect(page.locator('#needs')).toHaveText('2 things need you')
        const need = page.locator('[data-need]')
        await expect(need.locator('textarea')).toHaveCount(0)
        await need.first().locator('[data-write]').click()
        await expect(need.first().locator('textarea')).toBeFocused()
        await page.keyboard.type('Grey')
        await look(page, 'Home with an own answer')
        // What is typed survives a change of the page.
        await page.goto('/company')
        await page.goto('/')
        await expect(need.first().locator('textarea')).toHaveValue('Grey')
        await need.first().getByRole('button', { name: 'Send answer' }).click()
        await expect(page.locator('#needs')).toHaveText('1 thing needs you')
        await expect(page.locator('#needs')).toBeFocused()
        await need.getByRole('button', { name: 'Red' }).click()
        await expect(card(page, 'needs')).toHaveCount(0)
        await expect(title(page)).toBeFocused()
      })

      test('a paused schedule counts there, on Needs you and in the menu, once', async ({ page, site }) => {
        const id = await makeSchedule(page, await ready(page, site), { title: 'Daily news' })
        await send(page, `/api/schedules/${id}/switch`, { on: true })
        await page.goto('/')
        await expect(quiet(page)).toContainText('Nothing needs you')
        await expect(row(page, `coming.${id}`)).toBeVisible()
        await numbersAreRight(page, ZONE)
        await badDays(site, id)
        await tryNow(page)
        await expect(page.locator('#needs')).toHaveText('1 thing needs you')
        await expect(page.locator('[data-count]')).toHaveText('1 open')
        await expect(page.locator('[data-paused-card]')).toHaveCount(1)
        // It does not start any more, so it is not there either.
        await expect(card(page, 'coming')).toHaveCount(0)
        await numbersAreRight(page, ZONE)
        await look(page, 'Home with a paused schedule')
        await menu(page).getByRole('link', { name: 'Needs you' }).click()
        await expect(page).toHaveTitle('(1) Needs you - Corpo')
        await expect(page.locator('[data-nothing]')).toHaveCount(0)
        await expect(page.locator('[data-paused-card]')).toContainText(/Daily news is paused.*Landing page/s)
        await look(page, 'Needs you with a paused schedule')
        await toHome(page)
        await page.getByRole('link', { name: 'See what went wrong' }).click()
        await expect(page.locator('[data-schedule-title]')).toBeFocused()
        await expect(page.locator('[data-paused]')).toContainText('Corpo paused it today')
        await expect(page.locator('[data-run="not started"]')).toHaveCount(3)
        await look(page, 'paused schedule')
        await page.getByRole('switch').click()
        await expect(page.locator('[data-paused]')).toHaveCount(0)
        await expect(page.getByRole('switch')).toBeFocused()
        await expect(page.locator('[data-next]')).toBeVisible()
        expect((await homeOf(page)).paused).toEqual([])
        await page.goto('/')
        await expect(quiet(page)).toContainText('Nothing needs you')
        await expect(page.locator('[data-count]')).toHaveCount(0)
      })

      test('each kind of row leads to its page, and back comes to the same place', async ({ page, site, outside }) => {
        test.setTimeout(180_000)
        const work = door()
        outside!.answer = async r => {
          const asks = r.messages[1]!.content!
          if (asks.includes('Wait')) await work.wait()
          return plays({ researcher: [...asks.includes('Ask') ? [call('ask_owner', { question: 'Which colour?', choices: ['Red', 'Blue'] })] : [], call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')] })(r)
        }
        const id = await ready(page, site)
        const daily = await makeSchedule(page, id, { title: 'Every morning' })
        await send(page, `/api/schedules/${daily}/switch`, { on: true })
        const broken = await makeSchedule(page, id, { title: 'Daily news' })
        await send(page, `/api/schedules/${broken}/switch`, { on: true })
        await badDays(site, broken)
        await tryNow(page)
        const run = async (title: string, instructions: string, state: string) => {
          await send(page, `/api/schedules/${await makeSchedule(page, id, { title, instructions })}/run`)
          await untilState(page, title, state)
          return threadOf(page, title)
        }
        const done = await run('Quick one', 'Write', 'done')
        const stopped = await run('Stopped one', 'Ask', 'needs_you')
        await send(page, `/api/tasks/${(await stopped.answer()).task!.id}/stop`)
        await untilState(page, 'Stopped one', 'stopped')
        const live = await run('Slow one', 'Wait', 'working')
        const manager = await agentId(page, 'Product Manager')
        await send(page, `/api/agents/${manager}/pause`, { paused: true })
        const researcher = await agentId(page, 'Researcher')

        await page.goto('/projects')
        await toHome(page)
        await expect(row(page, `live.${live.id}`)).toBeVisible()
        await expect(row(page, `problem.${stopped.id}`)).toContainText('You stopped it')
        await expect(row(page, `problem.${manager}`)).toContainText('Product Manager is paused')
        await numbersAreRight(page, ZONE)
        const file = (await done.answer()).files[0]!.versionId
        // A whole row of a table is a link, so it is used at its right end.
        const rows: [at: string, to: string, whole?: true][] = [
          [`[data-row="live.${live.id}"]`, live.path, true], [`[data-row="agent.${researcher}"]`, `/company/${researcher}`, true], [`[data-row="project.${id}"]`, `/projects/${id}`, true],
          [`[data-row="recent.${done.id}"] td:first-child a`, done.path], [`[data-row="coming.${daily}"] a`, `/projects/${id}/schedules/${daily}`],
          [`[data-row="problem.${stopped.id}"] a`, stopped.path], [`[data-row="problem.${manager}"] a`, `/company/${manager}`],
          ['[data-number=spent] a', '/settings/models'], ['[data-card=spending] a >> nth=0', '/settings/models'], ['[data-paused-card] a', `/projects/${id}/schedules/${broken}`],
          ['[data-card=agents] a[href="/company"]', '/company'],
          ...size === 'laptop' ? [[`[data-row="agent.${researcher}"] td:nth-child(2) a`, live.path], [`[data-row="recent.${done.id}"] td:nth-child(2) a`, `${done.path}?file=${file}`], ['[data-card=projects] a[href="/projects"]', `/projects/${id}`]] as [string, string][] : [],
        ]
        for (const [at, to, whole] of rows) {
          await test.step(at, async () => {
            const el = page.locator(at).first()
            await el.scrollIntoViewIfNeeded()
            const top = await scrolled(page)
            const box = (await el.boundingBox())!
            await el.click(whole ? { position: { x: box.width - 6, y: box.height / 2 } } : {})
            await expect.poll(() => page.evaluate(() => location.pathname + location.search)).toBe(to)
            await expect(page.locator('[data-not-found]')).toHaveCount(0)
            await page.goBack()
            const link = whole ? el.locator('a').first() : el
            await expect(link).toBeFocused()
            expect(Math.abs(await scrolled(page) - top)).toBeLessThan(3)
          })
        }
        // The menu leads to the top again.
        await menu(page).getByRole('link', { name: 'Needs you' }).click()
        await toHome(page)
        await expect(card(page, 'live')).toBeVisible()
        expect(await scrolled(page)).toBe(0)
        work.open()
      })

      test('the Coordinator at work, and its question', async ({ page, site, outside }) => {
        const work = door()
        let asked = false
        outside!.answer = async r => {
          if (roleOf(r) !== 'coordinator') return story(r)
          if (asked) return plays({ coordinator: [call('finish', { message: 'x' }), call('finish', { message: 'Noted.' })] })(r)
          await work.wait()
          asked = true
          return call('ask_owner', { question: 'For which country?', choices: ['Indonesia', 'Germany'] })
        }
        const id = await ready(page, site)
        await send(page, `/api/projects/${id}/posts`, { text: 'Write about the prices' })
        await page.goto('/')
        const live = card(page, 'live').locator('[data-row]')
        const lead = row(page, `agent.${(await homeOf(page)).agents.list.find(a => a.builtin === 'coordinator')!.id}`)
        await expect(live).toHaveCount(1)
        await expect(live.getByRole('link')).toHaveText('Reads the chat of Landing page')
        await expect(live.getByRole('link')).toHaveAttribute('href', `/projects/${id}`)
        await expect(n(page, 'working.value')).toHaveText('1')
        if (size === 'laptop') await expect(lead.locator('td').nth(1).getByRole('link', { name: 'Reads the chat of Landing page' })).toHaveAttribute('href', `/projects/${id}`)
        // Its turns are no tasks, so these stay empty.
        await expect(lead.locator('[data-n$=".finished"], [data-n$=".stopped"]')).toHaveText(['', ''])
        await numbersAreRight(page, ZONE)
        await look(page, 'Home with the Coordinator at work')
        await live.click({ position: { x: 300, y: 8 } })
        await expect(page).toHaveURL(new RegExp(`/projects/${id}$`))
        await page.goBack()
        work.open()
        await expect(page.locator('[data-need]').getByRole('link', { name: 'Project chat' })).toHaveAttribute('href', `/projects/${id}`)
        await page.getByRole('button', { name: 'Indonesia' }).click()
        await expect(quiet(page)).toHaveText(/Nothing needs you.*Nobody is working.*No problems in the last 7 days/s)
        // A turn of the Coordinator is no result.
        await expect(page.locator('[data-card=live], [data-card=recent], [data-card=needs]')).toHaveCount(0)
      })

      test('a stopped task stands under Problems, and the number card jumps to it', async ({ page, site, outside }) => {
        outside!.answer = plays({ researcher: [call('ask_owner', { question: 'Which colour?', choices: ['Red'] })] })
        const id = await ready(page, site)
        await send(page, `/api/schedules/${await makeSchedule(page, id, { title: 'Stop me' })}/run`)
        await untilState(page, 'Stop me', 'needs_you')
        await page.goto('/')
        await expect(card(page, 'problems')).toHaveCount(0)
        await expect(page.locator('[data-jump]')).toHaveCount(0)
        const t = await threadOf(page, 'Stop me')
        await send(page, `/api/tasks/${(await t.answer()).task!.id}/stop`)
        await expect(n(page, 'problems.value')).toHaveText('1')
        await expect(n(page, 'problems.line')).toHaveText('1 task stopped')
        await expect(row(page, `problem.${t.id}`)).toContainText('You stopped it')
        await numbersAreRight(page, ZONE)
        await page.setViewportSize({ width: viewport.width, height: 500 })
        await expect(card(page, 'problems')).not.toBeInViewport({ ratio: 1 })
        await page.locator('[data-jump]').focus()
        await page.keyboard.press('Enter')
        await expect(row(page, `problem.${t.id}`).getByRole('link', { name: 'Stop me' })).toBeFocused()
        await expect(card(page, 'problems')).toBeInViewport({ ratio: 0.99 })
        // In view already, its frame answers the click, and for a moment only.
        await page.locator('[data-jump]').click()
        await expect(page.locator('[data-card=problems][data-found]')).toHaveCount(1)
        await expect(page.locator('[data-found]')).toHaveCount(0)
      })
    })

    test.describe(() => {
      test.use({ program: 'real' })
      test('the key of the model is gone: a card stays on top, because neither the steps nor the problems say it', async ({ page, site }) => {
        await ready(page, site)
        await page.goto('/')
        await expect(card(page, 'agents')).toBeVisible()
        await expect(page.locator('[data-add-key]')).toHaveCount(0)
        await removeModelKey(page)
        await expect(page.locator('[data-add-key]')).toBeVisible()
        await expect(page.locator('[data-step]')).toHaveCount(0)
        await expect(card(page, 'problems')).toHaveCount(0)
        await look(page, 'Home without a key')
      })
    })
  })
}

for (const width of [1440, 1280, 768, 390]) {
  withCamera(`a decision on Home at ${width}: both pages small, and one way in`, async ({ page, site, outside }) => {
    await page.setViewportSize({ width, height: 900 })
    outside!.answer = designStory()
    await send(page, `/api/projects/${await ready(page, site)}/posts`, { text: 'Design the landing page' })
    const d = await untilAsked(page)
    await page.goto('/')
    const need = card(page, 'needs').locator('[data-need]')
    await expect(need).toContainText(WHICH)
    await expect(need.locator('[data-small-pictures] img')).toHaveCount(2)
    // Nobody picks unseen, so there is no button.
    await expect(need.getByRole('button')).toHaveCount(0)
    await expect(need.locator('[data-compare]')).toHaveCount(1)
    expect((await need.boundingBox())!.height).toBeLessThan(330)
    await look(page, 'Home with a decision')
    expect(await cutTexts(page)).toEqual([])
    await need.locator('[data-compare]').click()
    await expect(page).toHaveURL(new RegExp(`${d.path}$`))
    await page.goBack()
    await expect(need.locator('[data-compare]')).toBeFocused()
  })
}

test.describe(() => {
  test.use({ program: 'real' })
  test('live runs of two projects and their results are all there', async ({ page, site, outside }) => {
    const work = door()
    outside!.answer = async r => {
      if (roleOf(r) === 'researcher' && r.messages[1]!.content!.includes('Wait')) await work.wait()
      return plays({ researcher: [call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')] })(r)
    }
    const one = await ready(page, site)
    await send(page, `/api/schedules/${await makeSchedule(page, one, { title: 'Quick' })}/run`)
    await untilState(page, 'Quick', 'done')
    const other = await makeProject(page, 'Another project')
    for (const [id, title] of [[one, 'Slow one'], [other, 'Slow two']] as const) await send(page, `/api/schedules/${await makeSchedule(page, id, { title, instructions: 'Wait' })}/run`)
    await page.goto('/projects/new')
    await toHome(page)
    const recent = card(page, 'recent').locator('[data-row]')
    await expect(card(page, 'live').locator('[data-row]')).toHaveCount(2)
    await expect(recent).toHaveText(/Quick.*Landing page.*a\.md/s)
    for (const width of [390, 768, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 })
      await look(page, 'Home with two live runs')
    }
    work.open()
    await expect(recent).toHaveCount(3)
    await expect(recent.filter({ hasText: 'Another project' })).toHaveCount(1)
    await numbersAreRight(page, ZONE)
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
  await expect(page.locator('#needs')).toHaveText('1 thing needs you')
  await expect(page.locator('[data-old]')).toHaveCount(0)
  await site.stop('SIGKILL')
  await expect(page.locator('[data-offline]')).toBeVisible()
  await expect(page.locator('[data-old]')).toHaveText('Last known state:')
  await expect(page.locator('#needs')).toHaveText('1 thing needs you')
  await site.start()
  await tryNow(page)
  await expect(page.locator('[data-offline], [data-old]')).toHaveCount(0)
  await numbersAreRight(page, ZONE)
})

test('the days of the numbers start at another hour than here, and the card says so', async ({ page, site }) => {
  await signIn(page, site)
  await send(page, '/api/limits', { limits: { timeZone: 'UTC' } })
  const line = card(page, 'spending').locator('[data-zone]')
  await expect(line).toHaveText('Days start at 07:00 here, midnight in UTC.Change')
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await look(page, 'Home with days in another time zone')
  }
  await line.getByRole('link', { name: 'Change' }).click()
  await expect(page).toHaveURL(/\/settings\/limits$/)
  await page.goBack()
  await expect(line.getByRole('link')).toBeFocused()
  await send(page, '/api/limits', { limits: { timeZone: 'Asia/Jakarta' } })
  await expect(line).toHaveCount(0)
  await numbersAreRight(page, ZONE)
  await send(page, '/api/limits', { limits: { timeZone: 'Asia/Singapore' } })
  await expect(line).toContainText('Days start at 23:00 here, midnight in Asia/Singapore.')
  // Another name for the same midnight is nothing to speak of.
  await send(page, '/api/limits', { limits: { timeZone: 'Asia/Bangkok' } })
  await expect(line).toHaveCount(0)
})

test('the last day of the chart is the one of the server, also when the browser has another date', async ({ page, site }) => {
  await signIn(page, site)
  const real = await homeOf(page)
  const d = { ...largeHome(real), spent: { ...largeHome(real).spent, days: real.spent.days.map((x, i) => ({ ...x, day: `2026-11-${String(i + 1).padStart(2, '0')}` })) } }
  await answerWith(page, () => d)
  await page.goto('/')
  const last = page.locator('[data-chart] [data-day]').last()
  await expect(last).toHaveAttribute('data-day', '2026-11-14')
  await expect(last).toContainText('today')
})

test.describe('requests for Home', () => {
  test('many changes make at most one request in two seconds, and the last state is shown', async ({ page, site }) => {
    await signIn(page, site)
    await untilState(page, SECOND, 'needs_you')
    const real = await homeOf(page)
    await ownStream(page)
    let at = Number(real.asOf) + 1000
    const asked: number[] = []
    let others = 0
    await page.route('**/api/home', r => { asked.push(Date.now()); return r.fulfill({ json: { ...real, asOf: String(at), finished: { ...real.finished, count: at } } }) })
    await page.route('**/api/questions', r => { others++; return r.fulfill({ json: { asOf: String(at), questions: real.questions, paused: [] } }) })
    await page.goto('/')
    await expect(n(page, 'finished.value')).toHaveText(String(at))
    await pause(page, 4500)
    asked.length = 0
    others = 0

    const first = Date.now()
    for (let i = 0; i < 60; i++) {
      at++
      await tell(page, at, ['/api/home', '/api/questions'])
      await pause(page, 100)
    }
    const end = Date.now()
    await expect(n(page, 'finished.value')).toHaveText(String(at), { timeout: 2600 - (Date.now() - end) })
    // The first one after a quiet time does not wait.
    expect(asked[0]! - first).toBeLessThan(600)
    const gaps = asked.slice(1).map((t, i) => t - asked[i]!)
    expect(gaps.length).toBeGreaterThan(1)
    for (const gap of gaps) expect(gap, gaps.join()).toBeGreaterThan(1800)
    // Every other address is asked for as before.
    expect(others).toBeGreaterThan(asked.length * 3)
    const count = asked.length
    await pause(page, 2500)
    expect(asked).toHaveLength(count)
  })

  test('what the owner does himself does not wait for the two seconds', async ({ page, site }) => {
    await signIn(page, site)
    await untilState(page, SECOND, 'needs_you')
    const asked: number[] = []
    await page.route('**/api/home', r => { asked.push(Date.now()); return r.continue() })
    await ownStream(page)
    await page.goto('/')
    await expect(page.locator('#needs')).toBeVisible()
    await pause(page, 4500)
    asked.length = 0
    // The pause begins now, and the real event of the answer is not heard here.
    await tell(page, Number((await homeOf(page)).asOf) + 1)
    await expect.poll(() => asked.length, { intervals: [20] }).toBe(1)
    await card(page, 'needs').getByRole('button', { name: 'Developers' }).click()
    await expect(card(page, 'needs')).toHaveCount(0)
    expect(asked[1]! - asked[0]!).toBeLessThan(1500)
  })

  test('the end of the day brings new numbers without any event', async ({ page, site }) => {
    await signIn(page, site)
    const real = await homeOf(page)
    await ownStream(page)
    let answer: HomeAnswer = { ...real, day: { ...real.day, end: Date.now() + 5000 } }
    let asked = 0
    await page.route('**/api/home', r => { asked++; return r.fulfill({ json: answer }) })
    await page.goto('/')
    await expect(n(page, 'finished.value')).toBeVisible()
    await pause(page, 3000)
    const before = asked
    answer = { ...real, finished: { ...real.finished, count: 77 } }
    await expect(n(page, 'finished.value')).toHaveText('77')
    expect(asked).toBe(before + 1)
  })
})

test('a card stays in its column while numbers arrive', async ({ page, site }) => {
  await signIn(page, site)
  const real = await homeOf(page)
  await ownStream(page)
  const big = largeHome(real)
  const cut = <T>(x: { total: number; list: T[] }, most: number) => ({ total: Math.min(x.total, most), list: x.list.slice(0, most) })
  const small: HomeAnswer = { ...big, questions: [], live: cut(big.live, 1), recent: cut(big.recent, 1), agents: cut(big.agents, 6), projects: cut(big.projects, 1), coming: cut(big.coming, 1), problems: { total: 0, list: [] } }
  let answer = small
  await answerWith(page, () => answer)
  await page.goto('/')
  const columns = () => page.locator('[data-column]').evaluateAll(all => all.map(c => [...c.querySelectorAll<HTMLElement>('[data-card]')].map(e => e.dataset.card)))
  await expect(card(page, 'recent')).toBeVisible()
  const before = await columns()
  let at = Number(real.asOf)
  const next = async (d: HomeAnswer) => { answer = { ...d, asOf: String(++at) }; await tell(page, at) }
  const grown: HomeAnswer = { ...small, live: cut(big.live, 5), recent: big.recent, projects: big.projects, coming: big.coming }
  await next(grown)
  await expect(card(page, 'recent').locator('[data-row]')).toHaveCount(6)
  expect(await columns()).toEqual(before)
  // The same numbers on a fresh page stand in other columns, so there was something to jump.
  await page.reload()
  await expect(card(page, 'recent').locator('[data-row]')).toHaveCount(6)
  const fresh = await columns()
  expect(fresh).not.toEqual(before)
  // With a new card they are chosen again.
  await next({ ...small, problems: big.problems })
  await expect(card(page, 'problems')).toBeVisible()
  expect((await columns()).flat()).toHaveLength(fresh.flat().length + 1)
})

test.describe('a large company', () => {
  for (const [name, long] of [['30 agents, 12 projects and 200 tasks', false], ['the longest names', true]] as const) {
    test(`${name}: nothing is cut and nothing scrolls sideways`, async ({ page, site }) => {
      test.setTimeout(150_000)
      await signIn(page, site)
      const d = largeHome(await homeOf(page), long)
      await answerWith(page, () => d)
      for (const [width, height] of [[1440, 900], [1280, 900], [768, 1024], [390, 844]] as const) {
        await page.setViewportSize({ width, height })
        await page.goto('/')
        await expect(page.locator('#needs')).toHaveText('7 things need you')
        await expect(page.locator('[data-card=needs] :is([data-need], [data-paused-card])')).toHaveCount(2)
        await expect(page.locator('[data-chart] [data-day]')).toHaveCount(14)
        await numbersAreRight(page, ZONE, d)
        for (const dark of [true, false]) {
          await page.evaluate(on => document.documentElement.classList.toggle('dark', on), dark)
          expect.soft(await cutTexts(page, long), `${width} ${dark ? 'dark' : 'light'}`).toEqual([])
        }
        await look(page, `Home, ${name}`)
      }
      // Each kind of problem leads to where it can be solved.
      expect(await card(page, 'problems').getByRole('link').evaluateAll(all => all.map(a => a.getAttribute('href')))).toEqual(['/settings/limits', '/settings/models', '/company/agent-7', '/projects/project-1/thread-70'])
      await expect(row(page, 'problem.limit')).toContainText(/Nothing new starts before (today|tomorrow) 07:00, unless you allow more\./)
      // On a phone the cards stand in the order of their weight.
      expect(await page.locator('[data-home] :is([data-card], [data-numbers])').evaluateAll(all => all.map(e => (e as HTMLElement).dataset.card ?? 'numbers'))).toEqual(['needs', 'numbers', 'live', 'agents', 'spending', 'recent', 'projects', 'coming', 'problems'])
      await card(page, 'needs').getByRole('link', { name: '5 more in Needs you' }).click()
      await expect(page).toHaveURL(/\/needs$/)
      // A choice with a very long word stays in its button there too.
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 900 })
        expect(await page.locator('[data-need] [role=group] button').evaluateAll(all => all.filter(b => b.scrollWidth > b.clientWidth + 1).length)).toBe(0)
      }
    })
  }

  test('on a normal morning the first view has what matters', async ({ page, site }) => {
    await signIn(page, site)
    const real = await homeOf(page)
    const big = largeHome(real)
    const d: HomeAnswer = { ...big, working: { now: 3, waiting: 0, atOnce: 4 }, questions: big.questions.slice(0, 1), live: { total: 3, list: big.live.list.slice(0, 3) } }
    await answerWith(page, () => d)
    await page.goto('/')
    await expect(page.locator('#needs')).toHaveText('2 things need you')
    for (const at of ['[data-card=needs]', '[data-numbers]', '[data-card=spending]', '[data-card=live]']) await expect(page.locator(at), at).toBeInViewport({ ratio: 1 })
  })
})

test('a question of yesterday says its day, on every page that shows it', async ({ page, site }) => {
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  const real = await homeOf(page)
  const questions = real.questions.map(q => ({ ...q, createdAt: q.createdAt - 24 * 60 * 60_000 }))
  await answerWith(page, () => ({ ...real, questions }))
  for (const path of ['/', '/needs']) {
    await page.goto(path)
    await expect(page.locator('[data-need]')).toContainText(/asked yesterday \d\d:\d\d/)
  }
  await page.goto((await threadOf(page, SECOND)).path)
  await expect(page.locator('[data-panel] [data-need]')).toContainText(/asked today \d\d:\d\d/)
})
