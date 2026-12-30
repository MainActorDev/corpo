import type { Page, Route } from '@playwright/test'
import { FIRST, LAPTOP, PHONE, SECOND, entry, expect, onNextPost, signIn, test, threadOf, untilState } from './support/test.ts'

const box = (page: Page) => page.locator('[data-panel] [data-composer] textarea')
/** Two clicks in the same moment, before the page can draw anything in between. */
const twice = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).evaluate((b: HTMLButtonElement) => { b.click(); b.click() })
/** The server does the work, but its answer gets lost on the way. */
const loseAnswer = async (r: Route) => { await r.fetch(); await r.abort() }

test('a failed send keeps the text, and a retry has one effect', async ({ page, site }) => {
  await signIn(page, site)
  const t = await threadOf(page, SECOND)
  await untilState(page, SECOND, 'needs_you')
  await page.goto(t.path)
  await onNextPost(page, '**/posts', loseAnswer)
  await box(page).fill('Keep it short')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-composer] [role=alert]')).toContainText('Your text is still here')
  await expect(box(page)).toHaveValue('Keep it short')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(box(page)).toHaveValue('')
  await expect(page.locator('[data-post-by]')).toHaveCount(1)
  expect((await t.answer()).posts.map(p => p.text)).toEqual(['Keep it short'])
  // The same words once more are a new message.
  await box(page).fill('Keep it short')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-post-by]')).toHaveCount(2)
})

test('the same after a reload between the two tries', async ({ page, site }) => {
  await signIn(page, site)
  const t = await threadOf(page, SECOND)
  await untilState(page, SECOND, 'needs_you')
  await page.goto(t.path)
  await onNextPost(page, '**/posts', loseAnswer)
  await box(page).fill('Use the new logo')
  await page.getByRole('button', { name: 'Send', exact: true }).last().click()
  await expect(page.locator('[data-composer] [role=alert]')).toBeVisible()
  await page.reload()
  await expect(box(page)).toHaveValue('Use the new logo')
  await box(page).press('Enter')
  await expect(box(page)).toHaveValue('')
  expect((await t.answer()).posts.map(p => p.text)).toEqual(['Use the new logo'])
})

test('a double click sends, answers and stops once', async ({ page, site }) => {
  await signIn(page, site)
  const t = await threadOf(page, SECOND)
  await untilState(page, SECOND, 'needs_you')
  const sent: string[] = []
  page.on('request', r => { if (r.method() === 'POST') sent.push(new URL(r.url()).pathname.split('/').at(-1)!) })
  await page.goto(t.project)
  await page.getByLabel('Message the project').fill('Hello team')
  await twice(page, 'Send')
  await expect(page.locator('[data-post-by]')).toHaveCount(1)
  await expect(page.locator('[data-reader]')).toContainText('The coordinator reads your message')
  // And that is true: its answer comes by itself.
  await expect(page.locator('[data-post-by=agent]').getByText('This is the demo, so a script answers')).toBeVisible()
  await page.goto('/needs')
  await twice(page, 'Developers')
  await expect(page.locator('[data-nothing]')).toBeVisible()
  expect(sent).toEqual(['posts', 'answer'])
  expect((await t.answer()).steps.filter(s => s.kind === 'owner')).toHaveLength(1)
})

test('a text that was not sent survives a reload, each in its own box', async ({ page, site }) => {
  await signIn(page, site)
  const t = await threadOf(page, SECOND)
  await untilState(page, SECOND, 'needs_you')
  await page.goto(t.path)
  await box(page).fill('For the thread')
  await page.getByLabel('Message the project').fill('For the project')
  await page.getByLabel('Answer in your own words').fill('Teachers')
  await page.reload()
  await expect(page.getByLabel('Message to the Product Manager')).toHaveValue('For the thread')
  await expect(page.getByLabel('Message the project')).toHaveValue('For the project')
  await expect(page.getByLabel('Answer in your own words')).toHaveValue('Teachers')
  await page.getByRole('button', { name: 'Send answer' }).click()
  await untilState(page, SECOND, 'done')
  await page.locator('[data-panel] [data-file="docs/brief.md"]').click()
  await expect(page.locator('[data-markdown]')).toContainText('Who it is for: Teachers')
})

test.describe(() => {
  test.use({ hold: 1 })
  test('a message says when the agent reads it, then that it did', async ({ page, site }) => {
    await signIn(page, site)
    await page.goto((await threadOf(page, FIRST)).path)
    await expect(page.locator('[data-kind=tool]').first()).toBeVisible()
    await box(page).fill('Look at the price too')
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-delivery]')).toHaveText('The agent reads it after its current step')
    site.go()
    await expect(page.locator('[data-delivery]')).toHaveText('Delivered')
    await expect(page.locator('[data-kind=owner]')).toContainText('Look at the price too')
    await expect(page.locator('[data-finished]')).toBeVisible()
    await expect(page.locator('[data-panel] [data-composer]')).toHaveCount(0)
  })
})

for (const place of ['Needs you', 'the thread'] as const) {
  test(`a question that another tab answered, on ${place}`, async ({ page, site, context }) => {
    await signIn(page, site)
    const t = await threadOf(page, SECOND)
    await untilState(page, SECOND, 'needs_you')
    // This tab hears nothing, so it still shows the question.
    await page.route('**/api/live*', r => r.abort())
    await page.goto(place === 'Needs you' ? '/needs' : t.path)
    await expect(page.locator('[data-need]')).toBeVisible()
    const other = await context.newPage()
    await other.goto('/needs')
    await other.getByRole('button', { name: 'Developers' }).click()
    await expect(other.locator('[data-nothing]')).toBeVisible()

    await page.getByRole('button', { name: 'Owners of small companies' }).click()
    await expect(page.locator('[data-late]')).toContainText('This was already answered: Who should the landing page speak to first?')
    await expect(page.locator('[data-need]')).toHaveCount(0)
    expect((await t.answer()).steps.find(s => s.kind === 'question')!.detail.result).toBe('Developers')
  })
}

test.describe(() => {
  test.use({ hold: 1 })
  for (const [device, size] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
    test(`says that the model thinks and writes, and for how long, on a ${device}`, async ({ page, site }) => {
      await page.setViewportSize(size)
      await signIn(page, site)
      const t = await threadOf(page, FIRST)
      for (const path of [t.path.slice(0, t.path.lastIndexOf('/')), t.path]) {
        await page.goto(path)
        const now = page.locator('[data-step-now]').filter({ visible: true }).first()
        await expect(now).toContainText('Thinking and writing')
        const seconds = async () => { const [m, s] = (/(\d+):(\d\d)$/.exec((await now.locator('[data-step-time]').innerText()).trim()) ?? []).slice(1).map(Number); return m! * 60 + s! }
        const first = await seconds()
        await expect.poll(seconds).toBeGreaterThan(first + 1)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
        if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/thinking-${device}-${path === t.path ? 'thread' : 'chat'}.png` })
      }
    })
  }

  test('stop asks first, stops once, and the waiting thread says that its files will not come', async ({ page, site }) => {
    await signIn(page, site)
    const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
    await page.goto(first.path)
    const stop = page.locator('[data-panel]').getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true })
    await stop.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toContainText(`"${FIRST}" stops at once`)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(stop).toBeFocused()
    expect((await first.answer()).task!.state).toBe('working')

    let sent = 0
    page.on('request', r => { if (r.url().endsWith('/stop')) sent++ })
    await stop.click()
    await twice(page, 'Stop the task')
    await expect(page.locator('[data-doing]').filter({ visible: true })).toHaveText('Stopped by you')
    await expect(page.locator('[data-panel] h2')).toBeFocused()
    await expect(page.locator('[data-finished]')).toContainText('stopped')
    expect(sent).toBe(1)
    await expect(entry(page, SECOND)).toContainText('Its files will not come')
    await page.goto(second.path)
    await expect(page.locator('[data-waits]')).toContainText(`The files of "${FIRST}" will not come, because that task was stopped`)
  })
})
