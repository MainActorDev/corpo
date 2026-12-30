import type { Page } from '@playwright/test'
import type { LimitsAnswer, SpendAnswer } from '../../server/src/api-types.ts'
import { ready, say, send } from './support/company.ts'
import { FIRST, SECOND, roleOf, story } from './support/outside.ts'
import { api, entry, expect, onNextPost, signIn, test, untilState } from './support/test.ts'

test.use({ program: 'real' })
const limits = async (page: Page) => (await api<LimitsAnswer>(page, '/api/limits')).limits
const form = (page: Page, field: string) => page.locator(`[data-limit=${field}]`)
async function type(page: Page, field: string, text: string) {
  await form(page, field).getByRole('textbox').fill(text)
  // While the last one is being saved, Enter does nothing.
  await expect(form(page, field).getByRole('button')).toBeEnabled()
  await form(page, field).getByRole('textbox').press('Enter')
}
/** The digits are moved, so this has no rounding either. */
const usd = (micros: number) => { const s = String(micros).padStart(7, '0'); return `$${s.slice(0, -6)}.${s.slice(-6).replace(/0{1,4}$/, '')}` }

test('money is kept to the last digit, and what is out of bounds is said before anything is sent', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/settings/limits')
  for (const [typed, micros, shown] of [['0.10', 100_000, '0.10'], ['1.15', 1_150_000, '1.15'], ['$2.3', 2_300_000, '2.30'], ['8.2', 8_200_000, '8.20'], ['0.290001', 290_001, '0.290001'], ['1,000', 1_000_000_000, '1000.00'], ['4.35', 4_350_000, '4.35']] as const) {
    await type(page, 'dayMicros', typed)
    await expect(form(page, 'dayMicros').getByRole('textbox')).toHaveValue(shown)
    await expect.poll(async () => (await limits(page)).dayMicros, typed).toBe(micros)
  }
  let sent = 0
  page.on('request', r => { if (r.method() === 'POST') sent++ })
  const wrong = page.getByRole('alert')
  for (const [field, typed, words] of [
    ['dayMicros', '0.09', 'The smallest is $0.10.'], ['dayMicros', '1000.01', 'The largest is $1000.00.'], ['taskMicros', '100.000001', 'The largest is $100.00.'], ['taskMicros', '1,5', 'Type an amount in dollars, such as 1.50.'],
    ['taskMicros', '', 'Type an amount in dollars'], ['taskMicros', '1e3', 'Type an amount in dollars'], ['taskMicros', '-1', 'Type an amount in dollars'], ['taskTokens', '49999', 'The smallest is 50,000 tokens.'], ['taskTokens', '20,000,001', 'The largest is 20,000,000 tokens.'], ['taskTokens', '1.5', 'Type a whole number'],
  ] as const) {
    await type(page, field, typed)
    await expect(wrong, typed).toContainText(words)
    await form(page, field).getByRole('textbox').fill('1')
    await expect(wrong).toHaveCount(0)
  }
  expect(sent).toBe(0)
  await type(page, 'taskTokens', '750,000')
  await type(page, 'taskMicros', '1.15')
  await expect.poll(async () => { const l = await limits(page); return [l.taskTokens, l.taskMicros] }).toEqual([750_000, 1_150_000])
})

test('a saved limit never shows the old one again while the new answer is on its way', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/settings/limits')
  const field = form(page, 'dayMicros').getByRole('textbox')
  await expect(field).toHaveValue('5.00')
  let release = () => {}
  const held = new Promise<void>(done => { release = done })
  await page.route('**/api/limits', async r => {
    if (r.request().method() === 'GET') await held
    await r.continue()
  })
  const saved = page.waitForResponse(r => r.url().endsWith('/api/limits') && r.request().method() === 'POST')
  const asked = page.waitForRequest(r => r.url().endsWith('/api/limits') && r.method() === 'GET')
  await type(page, 'dayMicros', '7.5')
  await saved
  await asked
  await expect(page.locator('[data-said]')).toContainText('saved')
  expect(await field.inputValue()).toBe('7.5')
  release()
  await expect(field).toHaveValue('7.50')
  await page.unrouteAll({ behavior: 'wait' })
})

test('steps, the list of time zones, and a second tab that sees each change', async ({ page, site, context }) => {
  await signIn(page, site)
  await page.goto('/settings/limits')
  const other = await context.newPage()
  await other.goto('/settings/limits')
  await expect(page.locator('[data-name="One task"]')).toContainText('A change counts only for new tasks')
  await expect(page.locator('[data-name="Everything together"]')).toContainText('A change counts at once')
  const time = (p: Page) => p.getByRole('group', { name: 'Time for one task' }).locator('[data-number]')
  // Many quick clicks are one number in the end, and none is lost.
  const more = page.getByRole('button', { name: 'More: Time for one task' })
  for (let i = 0; i < 7; i++) await more.click()
  await expect(time(page)).toHaveText('65 min')
  await expect(time(other)).toHaveText('65 min')
  await expect.poll(async () => (await limits(page)).taskMs).toBe(65 * 60_000)

  const atOnce = (p: Page) => p.getByRole('group', { name: 'Agents working at once' })
  await atOnce(page).getByRole('button', { name: /^More/ }).click()
  await expect(atOnce(other)).toContainText('5')
  await expect(atOnce(page).getByRole('button', { name: /^More/ })).toHaveAttribute('aria-disabled', 'true')
  await atOnce(page).getByRole('button', { name: /^More/ }).click({ force: true })
  for (let n = 5; n > 1; n--) await atOnce(page).getByRole('button', { name: /^Less/ }).click()
  await expect(atOnce(page).getByRole('button', { name: /^Less/ })).toHaveAttribute('aria-disabled', 'true')
  await expect.poll(async () => (await limits(page)).atOnce).toBe(1)

  await page.getByLabel('Time zone').selectOption('Asia/Jakarta')
  await expect(other.getByLabel('Time zone')).toHaveValue('Asia/Jakarta')
  await type(page, 'dayMicros', '7.77')
  await expect(form(other, 'dayMicros').getByRole('textbox')).toHaveValue('7.77')
  // What is being typed in the other tab is not taken away.
  await form(other, 'dayMicros').getByRole('textbox').fill('9.99')
  await type(page, 'dayMicros', '6.66')
  await expect(other.locator('[data-name=Today]').first()).toContainText('$6.66')
  await expect(form(other, 'dayMicros').getByRole('textbox')).toHaveValue('9.99')
  await other.reload()
  await expect(form(other, 'dayMicros').getByRole('textbox')).toHaveValue('9.99')
})

test('what is typed while a limit is being saved is kept', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/settings/limits')
  let arrived = (): void => {}
  let go = (): void => {}
  const [there, held] = [new Promise<void>(r => { arrived = r }), new Promise<void>(r => { go = r })]
  await onNextPost(page, '**/api/limits', async r => { arrived(); await held; await r.continue() })
  await type(page, 'dayMicros', '4.35')
  await there
  await form(page, 'dayMicros').getByRole('textbox').fill('0.09')
  go()
  await expect.poll(async () => (await limits(page)).dayMicros).toBe(4_350_000)
  await expect(form(page, 'dayMicros').getByRole('button')).toBeEnabled()
  await expect(form(page, 'dayMicros').getByRole('textbox')).toHaveValue('0.09')
})

test('a change that does not arrive says so, and the retry saves it', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/settings/limits')
  await onNextPost(page, '**/api/limits', async r => { await r.fetch(); await r.abort() })
  await type(page, 'dayMicros', '3.21')
  await expect(page.getByRole('alert')).toContainText('Not saved.')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect((await limits(page)).dayMicros).toBe(3_210_000)
  await onNextPost(page, '**/api/limits', r => r.abort())
  await page.getByRole('button', { name: 'More: Time for one task' }).click()
  await expect(page.getByRole('alert')).toContainText('Not saved.')
  expect((await limits(page)).taskMs).toBe(30 * 60_000)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(async () => (await limits(page)).taskMs).toBe(35 * 60_000)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('every number of the spend is the one of the API, with what is held apart', async ({ page, site, outside }) => {
  // The first call of the Researcher tells no numbers, so its whole reservation stays held.
  let first = true
  outside!.answer = async r => {
    const reply = await story(r)
    if (roleOf(r) !== 'researcher' || !first || 'status' in reply) return reply
    first = false
    return { ...reply, usage: null }
  }
  const id = await ready(page, site)
  await page.goto('/settings/models')
  await expect(page.locator('[data-no-spend]')).toBeVisible()
  await send(page, `/api/projects/${id}/posts`, { text: 'Compare the tools' })
  await untilState(page, SECOND, 'needs_you')
  const s = await api<SpendAnswer>(page, '/api/spend')
  const today = s.days.at(-1)!
  expect(today.settledMicros).toBeGreaterThan(0)
  expect(today.reservedMicros).toBeGreaterThan(0)
  await expect(page.locator('[data-today=spent]')).toHaveText(`${usd(today.settledMicros)} spent`)
  await expect(page.locator('[data-today=held]')).toHaveText(`${usd(today.reservedMicros)} held`)
  await expect(page.locator('[data-today=limit]')).toHaveText('limit $5.00')
  await expect(page.locator('[data-fact="30 days"]')).toHaveText(usd(s.days.reduce((n, d) => n + d.settledMicros, 0)))
  await expect(page.locator('[data-name="Last 30 days"]')).toContainText('for calls whose cost is not known')
  const row = page.locator(`[data-day="${today.day}"]`)
  await expect(row.locator('td')).toHaveText([/.+/, String(today.calls), today.tokensIn.toLocaleString('en-US'), today.tokensCached.toLocaleString('en-US'), today.tokensOut.toLocaleString('en-US'), usd(today.settledMicros), usd(today.reservedMicros)])
  expect(s.agents.map(a => a.agent.name).sort()).toEqual(['Coordinator', 'Product Manager', 'Researcher'])
  for (const a of s.agents) {
    const line = page.locator(`[data-agent-spend="${a.agent.name}"]`)
    await expect(line.locator('td')).toHaveText([new RegExp(`${a.agent.name}$`), a.agent.model, String(a.calls), a.tokensIn.toLocaleString('en-US'), a.tokensOut.toLocaleString('en-US'), usd(a.settledMicros), usd(a.reservedMicros)])
  }
  await expect(page.locator('[data-name="Web search"]')).toHaveText(/Searches\s*1\s*0 pages read/)
  // SearXNG costs no credits, so there is no line for them.
  await expect(page.locator('[data-name="Credits at Tavily"]')).toHaveCount(0)
  await expect(page.locator('[data-price]')).toHaveText('Reads 1M tokens at once. For a million tokens: $1.40 in, $4.40 out.')
  const { today: used } = await api<LimitsAnswer>(page, '/api/limits')
  expect(used.spentMicros).toBe(today.settledMicros + today.reservedMicros)
  await page.goto('/settings/limits')
  await expect(page.locator('[data-name=Today]').first()).toHaveText(`${usd(used.spentMicros)} of $5.00 used today, with ${usd(today.reservedMicros)} held for calls whose cost is not known.`)
})

test('a lower day limit stops the next step at once', async ({ page, site }) => {
  const id = await ready(page, site)
  await page.goto('/settings/limits')
  await type(page, 'dayMicros', '0.10')
  await expect.poll(async () => (await limits(page)).dayMicros).toBe(100_000)
  await page.goto(`/projects/${id}`)
  await say(page, 'Compare the tools')
  // The Researcher's first call could cost more than that, so it is not made.
  await untilState(page, FIRST, 'needs_you')
  await expect(entry(page, FIRST)).toContainText('more than may be spent today')
})
