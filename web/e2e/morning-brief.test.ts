// The page that a plugin brings, with the real plugin "Morning brief": from the main menu to a brief, all by clicks, and every state.
import type { Page } from '@playwright/test'
import type { BriefsAnswer, PluginsAnswer } from '../../server/src/api-types.ts'
import { ready } from './support/company.ts'
import { inDatabase } from './support/hostile.ts'
import { look } from './support/look.ts'
import { call, plays, type Answer } from './support/outside.ts'
import { MORNING, fillsThePlace, frameState, inside, install, openPage, putBriefs, shelfOf, type BriefWords } from './support/plugins.ts'
import { makeSchedule, schedulesIn } from './support/schedules.ts'
import { agentId, give, skillNamed } from './support/skills.ts'
import { LAPTOP, PHONE, api, expect, test } from './support/test.ts'

test.use({ program: 'shelf', timezoneId: 'Asia/Jakarta' })
const DAY = 24 * 60 * 60_000
const FEED = 'https://iosdevweekly.com/issues.rss'
const SITE = 'iosdevweekly.com'
const story = (n: number, title: string) => ({ title, address: `https://${SITE}/entry-${n}`, source: 'Leafpost', text: `What happened in story ${n}.`, why: `It matters for reason ${n}.`, topic: 'Plants' })
/** The agent opens its skill, reads a feed and hands in a brief. `heard`: what the feed tool told it. */
function writes(title: string, first = 1) {
  const heard: string[] = []
  const answer: Answer = r => {
    const told = r.messages.findLast(m => m.role === 'tool')?.content
    if (typeof told === 'string' && told.includes('These sources were read')) heard.push(told)
    return plays({ researcher: [call('open_skill', { name: MORNING }), call('read_feeds', { addresses: [FEED] }), call('hand_in_brief', { title, intro: 'A short day.', stories: [story(first, `${title}, first story`), story(first + 1, `${title}, second story`)] })] })(r)
  }
  return { answer, heard }
}
async function toPlugins(page: Page, size: string, entry = 'All plugins'): Promise<void> {
  const hasPages = (await api<PluginsAnswer>(page, '/api/plugins')).plugins.some(p => p.page)
  await page.goto('/')
  if (size === 'phone') {
    await page.locator('[data-account]').click()
    await page.getByRole('menuitem', { name: hasPages ? entry : 'Plugins', exact: true }).click()
    // While the menu goes away, it lets no click through to what is below it.
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.locator('[data-account]')).toBeFocused()
  } else if (hasPages) {
    await page.locator('[data-plugins-menu]').click()
    await page.locator('[data-submenu]').getByRole('link', { name: entry, exact: true }).click()
  } else { await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Plugins' }).click() }
}
const todo = (page: Page, id: string) => page.locator(`[data-todo="${id}"]`)

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`from the main menu to a brief and to the next day, on a ${size}`, async ({ page, site, outside, trouble }) => {
    test.setTimeout(240_000)
    await page.setViewportSize(viewport)
    shelfOf(site).morning()
    const project = await ready(page, site)

    // Before the install: everything that it asks for and brings.
    await toPlugins(page, size)
    await expect(page.locator('[data-plugins-menu]')).toHaveCount(0)
    await expect(page.locator('[data-name="Ready to install"] [data-plugin-row]')).toHaveCount(1)
    await look(page, 'the list of plugins')
    await page.locator(`[data-plugin-row=${MORNING}] a`).click()
    await expect(page).toHaveURL(/\/plugins\/morning-brief$/)
    await expect(page.locator('[data-name=About]')).toContainText(/Says it is from\s*Corpo/)
    await expect(page.locator('[data-name=Access] li')).toHaveCount(3)
    await expect(page.locator('[data-name=Needs] li')).toHaveText([/News feeds.*Installed/s, /Web search.*Installed/s])
    await expect(page.locator('[data-skill=add]')).toContainText('no agent gets it by itself')
    await expect(page.locator('[data-name=Brings]')).toContainText('Every day at 06:00')
    await expect(page.locator('[data-name="Not run"]')).toContainText('This one has none.')
    await look(page, 'before the install')
    await page.locator('[data-install]').click()

    // After it: three things are left, and each link leads to where it is done.
    await expect(page.locator('[data-todo-title]')).toHaveText('Three things are left to do')
    await expect(page.locator('[data-todo-title]')).toBeFocused()
    await expect(page.locator('[data-install]')).toHaveCount(0)
    await look(page, 'after the install')
    await todo(page, 'skill').locator('[data-go]').click()
    await expect(page).toHaveURL(/\/company$/)
    await page.getByRole('link', { name: 'Researcher' }).first().click()
    await page.locator('[data-others]').click()
    await page.locator(`[data-use="${MORNING}"]`).getByRole('switch').first().click()
    await expect.poll(async () => (await skillNamed(page, MORNING)).agents.length).toBe(1)
    await toPlugins(page, size)
    await page.locator(`[data-plugin-row=${MORNING}] a`).click()
    await expect(page.locator('[data-todo-title]')).toHaveText('Two things are left to do')
    await expect(todo(page, 'access')).toContainText('Researcher has the skill. It may not use News feeds yet.')
    await todo(page, 'access').locator('[data-go]').click()
    await page.locator('[data-access="News feeds"]').getByRole('switch').click()
    await expect(page.locator('[data-access="News feeds"]').getByRole('switch')).toHaveAttribute('aria-checked', 'true')

    await toPlugins(page, size, 'Morning brief')
    await expect(frameState(page)).toHaveAttribute('data-plugin-frame', 'shown')
    await expect(inside(page).locator('[data-today=first]')).toBeVisible()
    await inside(page).locator('[data-to-plugin]').click()
    await expect(page.locator('[data-todo-title]')).toHaveText('One thing is left to do')
    await todo(page, 'schedule').locator('[data-go]').click()
    await expect(page.locator('[data-from-plugin]')).toContainText('Nothing is saved before you press Save.')
    await expect(page.locator('[data-field=title] input')).toHaveValue('Morning brief')
    await expect(page.locator('[data-field=time] input')).toHaveValue('06:00')
    await expect(page.locator('[data-field=timeZone] :is(select, input)')).toHaveValue('Asia/Jakarta')
    expect(await schedulesIn(page, project)).toEqual([])
    await look(page, 'the form from the plugin')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('[data-schedule-title]')).toHaveText('Morning brief')
    const one = writes('The first day')
    outside!.answer = one.answer
    await page.getByRole('switch').click()
    await page.locator('[data-run-now]').click()
    await expect(page.locator('[data-run]')).toHaveAttribute('data-run', 'done')

    // The brief, and its marks. A second click takes one back.
    await toPlugins(page, size, 'Morning brief')
    const brief = inside(page)
    await expect(brief.locator('[data-brief-title]')).toHaveText('The first day')
    await expect(brief.locator('[data-story]')).toHaveCount(2)
    await fillsThePlace(page)
    await look(page, 'the page with a brief')
    const useful = brief.locator('[data-brief-foot] [data-mark=useful]')
    await useful.click()
    await expect(useful).toHaveAttribute('aria-pressed', 'true')
    await expect(useful).toBeFocused()
    await expect(brief.locator('[data-marked]')).toHaveText('You marked it: Useful')
    const more = brief.locator('[data-story="1"] [data-mark=more]')
    await more.click()
    await expect(more).toHaveAttribute('aria-pressed', 'true')
    const less = brief.locator('[data-story="2"] [data-mark=less]')
    await less.click()
    await expect(less).toHaveAttribute('aria-pressed', 'true')
    await less.click()
    await expect(less).toHaveAttribute('aria-pressed', 'false')
    await expect(brief.locator('[role=alert]')).toHaveCount(0)
    await expect.poll(() => { let n = 0; inDatabase(site.dir, db => { n = Object.values(db.prepare('select (select count(*) from brief where mark is not null)*10 + (select count(*) from brief_story where mark is not null) n').get() as object)[0] as number }); return n }).toBe(11)

    // A story opens at once in a new tab that knows nothing of Corpo, because Corpo gave its address.
    await page.context().route(`https://${SITE}/**`, r => r.fulfill({ body: 'outside', contentType: 'text/html' }))
    const tab = page.context().waitForEvent('page')
    await brief.locator('[data-story="1"] [data-source]').click()
    const opened = await tab
    await opened.waitForLoadState()
    expect([opened.url(), await opened.evaluate(() => [window.opener, document.referrer])]).toEqual([`https://${SITE}/entry-1`, [null, '']])
    await opened.close()
    expect(trouble.elsewhere.splice(0)).toEqual([`https://${SITE}/entry-1`])
    await expect(page.locator('[data-asked-address]')).toHaveCount(0)
    await brief.locator('[data-to-schedule]').click()
    await expect(page.locator('[data-schedule-title]')).toHaveText('Morning brief')

    // The next day the agent hears of the marks, and the page shows both days.
    await site.stop()
    inDatabase(site.dir, db => { for (const sql of ['update brief set created_at=created_at-?', 'update schedule_run set at=at-?']) db.prepare(sql).run(DAY) })
    await site.start()
    const two = writes('The second day', 5)
    outside!.answer = two.answer
    await page.reload()
    await page.locator('[data-run-now]').click()
    await expect(page.locator('[data-run=done]')).toHaveCount(2)
    expect(two.heard[0]).toContain('useful brief: The first day')
    expect(two.heard[0]).toContain('more like: The first day, first story')
    expect(two.heard[0]).not.toContain('less of')
    await toPlugins(page, size, 'Morning brief')
    await expect(brief.locator('[data-brief-title]')).toHaveText('The second day')
    await brief.locator('[data-older]').click()
    await expect(brief.locator('[data-brief-title]')).toHaveText('The first day')
    await expect(brief.locator('[data-brief-foot] [data-mark=useful]')).toHaveAttribute('aria-pressed', 'true')
    await expect(brief.locator('[data-older]')).toHaveAttribute('aria-disabled', 'true')
    await brief.locator('[data-all-briefs]').click()
    await expect(brief.locator('[data-brief-row]')).toHaveText([/No mark.*The second day/s, /Useful.*The first day/s])
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await expect(brief.locator('[data-brief-title]')).toHaveText('The second day')
    await expect(brief.locator('[data-all-briefs]')).toBeFocused()
  })
}

test('skill and schedule from before: nothing asks for a second one, and both go on', async ({ page, site, outside }) => {
  const shelf = shelfOf(site)
  shelf.morning()
  const project = await ready(page, site)
  // The owner brought the skill himself, and his schedule is on.
  await install(page, MORNING)
  await give(page, (await skillNamed(page, MORNING)).id, 'Researcher')
  await page.goto(`/company/${await agentId(page, 'Researcher')}`)
  await page.locator('[data-access="News feeds"]').getByRole('switch').click()
  await expect(page.locator('[data-access="News feeds"]').getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  const id = await makeSchedule(page, project, { title: 'My news', instructions: 'Make the brief.' })
  await page.goto(`/projects/${project}/schedules/${id}`)
  await page.getByRole('switch').click()
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  await page.goto(`/plugins/${MORNING}`)
  await page.locator('[data-more]').click()
  await page.locator('[data-remove]').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page).toHaveURL(/\/plugins$/)
  expect((await skillNamed(page, MORNING)).agents.map(a => a.name)).toEqual(['Researcher'])

  await page.locator(`[data-plugin-row=${MORNING}] a`).click()
  await expect(page.locator('[data-skill=same]')).toContainText('You have exactly this skill already')
  await page.locator('[data-install]').click()
  await expect(page.locator('[data-todo-title]')).toHaveText('Everything is done')
  await expect(page.locator('[data-todo]')).toHaveCount(0)
  await expect(page.locator('[data-works]')).toHaveText('My news in Landing page is on.')
  expect((await schedulesIn(page, project)).map(s => [s.id, s.on])).toEqual([[id, true]])
  expect((await skillNamed(page, MORNING)).agents.map(a => a.name)).toEqual(['Researcher'])
  outside!.answer = writes('Still going').answer
  await page.goto(`/projects/${project}/schedules/${id}`)
  await page.locator('[data-run-now]').click()
  await expect(page.locator('[data-run]')).toHaveAttribute('data-run', 'done')
  await expect((await openPage(page, MORNING)).locator('[data-brief-title]')).toHaveText('Still going')
})

const fill = (start: string, max: number): string => `${start}${' and it goes on with more words than anybody needs'.repeat(20)}`.slice(0, max)
const WORD = 'Balkonpflanzenbewaesserungsanlagenverordnungsentwurf'.repeat(16)
const longest: BriefWords = {
  title: `${WORD.slice(0, 70)} ${fill('is the title', 48)}`, intro: fill('This intro is as long as it may be', 400), failed: [{ address: `https://${WORD.slice(0, 50).toLowerCase()}.example/${WORD.slice(0, 300)}`, why: 'the site sent something that is not a feed' }],
  stories: Array.from({ length: 10 }, (_, i) => ({
    title: i === 1 ? WORD.slice(0, 200) : fill(`Story ${i + 1}`, 200), address: `https://${`${WORD.slice(0, 60).toLowerCase()}.`.repeat(3)}example/${'a-long-path/'.repeat(140)}`, source: i % 2 ? WORD.slice(0, 80) : fill('A source', 80),
    topic: i % 2 ? WORD.slice(0, 60) : fill('A topic', 60), text: i === 1 ? WORD.slice(0, 800) : fill('What happened', 800), why: i === 1 ? WORD.slice(0, 300) : fill('Why', 300), mark: i === 0 ? 'more' as const : null,
  })),
}
const HARM = `<img src=x onerror="window.ran=1"><script>window.ran=1</script>`
const hostile: BriefWords = { title: HARM, intro: HARM, failed: [{ address: HARM, why: HARM }], stories: [{ title: HARM, address: 'javascript:window.ran=1', source: HARM, text: HARM, why: HARM, topic: HARM }] }

test('the longest texts, hostile texts and two projects, at every width and in both themes', async ({ page, site }) => {
  test.setTimeout(240_000)
  shelfOf(site).morning()
  const project = await ready(page, site)
  const second = (await page.evaluate(async () => (await (await fetch('/api/projects', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: 'second-project-0001', name: 'Deliveries with a name that is really quite long', goal: 'x' }) })).json()) as { projectId: string })).projectId
  await install(page, MORNING)
  const agent = await agentId(page, 'Researcher')
  const now = Date.now()
  await site.stop()
  putBriefs(site, project, agent, [{ ...longest, at: now - 1000 }, { ...hostile, at: now - DAY }])
  putBriefs(site, second, agent, [{ title: 'Two boats', intro: '', stories: [], at: now - 2000 }])
  await site.start()
  const frame = inside(page)
  for (const width of [1440, 1280, 768, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await openPage(page, MORNING)
    await frame.locator('[data-brief-title]').waitFor()
    for (const scheme of ['dark', 'light']) {
      await page.evaluate(d => document.documentElement.classList.toggle('dark', d), scheme === 'dark')
      await frame.locator('html').evaluate((e, d) => e.classList.toggle('dark', d), scheme === 'dark')
      for (const [name, project] of [['two', 1], ['longest', 0]] as const) {
        await frame.locator('[data-brief-projects] button').nth(project).click()
        await frame.locator('[data-brief-title]').waitFor()
        const wrong = await frame.locator('html').evaluate(html => {
          const out: string[] = []
          if (html.scrollWidth > innerWidth) out.push(`scrolls sideways by ${html.scrollWidth - innerWidth}`)
          for (const e of document.querySelectorAll<HTMLElement>('#page *')) {
            const r = e.getBoundingClientRect()
            if (!e.checkVisibility() || e.closest('svg, .sr-only, .cut') || e.querySelector('.sr-only') && e.clientWidth < 30 || r.width <= 1) continue
            const text = `${e.tagName} ${e.textContent!.trim().slice(0, 30)}`
            if (r.right > innerWidth + 1 || r.left < -1) out.push(`past the edge: ${text}`)
            if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline') out.push(`cut: ${text}`)
            if (innerWidth < 768 && e.matches('button, a') && !e.matches('[data-source]') && r.height < 43.5) out.push(`small: ${text} ${r.height}`)
          }
          return out
        })
        expect.soft(wrong, `${name} ${width} ${scheme}`).toEqual([])
      }
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/longest-${width}-${scheme}.png` })
    }
  }
  await frame.locator('[data-older]').click()
  await expect(frame.locator('[data-brief-title]')).toHaveText(HARM)
  await expect(frame.locator('[data-story] h2')).toHaveText(HARM)
  await expect(frame.locator('[data-source], #page img, #page script')).toHaveCount(0)
  expect(await frame.locator('html').evaluate(() => (window as unknown as { ran?: number }).ran)).toBeUndefined()
})

test('a mark that cannot be saved goes back and says so, and the page shows every state of today', async ({ page, site }) => {
  shelfOf(site).morning()
  const project = await ready(page, site)
  await install(page, MORNING)
  await give(page, (await skillNamed(page, MORNING)).id, 'Researcher')
  const id = await makeSchedule(page, project)
  const agent = await agentId(page, 'Researcher')
  const now = Date.now()
  await site.stop()
  putBriefs(site, project, agent, [{ title: 'Of yesterday', intro: '', stories: [], at: now - DAY }])
  await site.start()
  const frame = await openPage(page, MORNING)
  const today = frame.locator('[data-today]')
  await expect(today).toHaveAttribute('data-today', 'off')
  await expect(today).toContainText('Read the last one: Of yesterday')
  await frame.locator('[data-to-last]').click()

  await page.route('**/call', r => r.request().postDataJSON().tool === 'mark_brief' ? r.fulfill({ status: 500, json: { error: { code: 'internal', message: 'Something went wrong on the server.' } } }) : r.continue())
  const useful = frame.locator('[data-mark=useful]')
  await useful.click()
  await expect(frame.locator('[data-brief-foot] [role=alert]')).toContainText('Not saved.')
  await expect(useful).toHaveAttribute('aria-pressed', 'false')
  await page.unroute('**/call')
  await frame.getByRole('button', { name: 'Try again' }).click()
  await expect(useful).toHaveAttribute('aria-pressed', 'true')
  await expect(frame.locator('[data-brief-foot] [role=alert]')).toHaveCount(0)

  // What my_schedules says decides what stands in the place of today.
  const at = Date.now()
  const base = { id, projectId: project, projectName: 'Landing page', title: 'Daily', state: 'on', nextAt: at + 2 * 60 * 60_000, lastRun: null }
  const run = (result: string, more = {}) => ({ result, plannedAt: at, startedAt: at, lateMs: 0, threadId: 't', ...more })
  for (const [state, more, words] of [
    ['next', {}, 'No brief yet today'], ['live', { lastRun: run('open') }, 'is being written'], ['asks', { lastRun: run('open', { startedAt: at - DAY }) }, 'It may wait for your answer'], ['paused', { state: 'paused', nextAt: null }, 'The schedule is paused'],
    ['left', { lastRun: run('left out') }, 'was left out'], ['failed', { lastRun: run('not started', { startedAt: null }) }, 'could not start'], ['failed', { lastRun: run('stopped') }, 'was stopped before the brief was ready'], ['off', { state: 'off', nextAt: null }, 'The schedule is off'],
  ] as const) {
    await page.route('**/call', r => r.request().postDataJSON().tool === 'my_schedules' ? r.fulfill({ json: { result: { schedules: [{ ...base, ...more }] }, asOf: '0' } }) : r.continue())
    await openPage(page, MORNING)
    await expect(today).toHaveAttribute('data-today', state)
    await expect(today).toContainText(words)
    await look(page, `today ${state}`)
    await page.unroute('**/call')
  }
  expect((await api<BriefsAnswer>(page, `/api/projects/${project}/briefs`)).briefs).toHaveLength(1)
})
