// AI providers on the page: what a test says, a changed address, who thinks with what, and work without a price.
import type { Page } from '@playwright/test'
import type { NewProviderAnswer } from '../../server/src/api-types.ts'
import type { Reply } from '../../server/test/support/fakes.ts'
import { CLAUDE, PLAIN, anthropicAt } from '../../server/test/support/models.ts'
import { KEYS, makeProject, ready, saveProvider, send, theModels } from './support/company.ts'
import { roleOf } from './support/outside.ts'
import { FIRST, LAPTOP, PHONE, SECOND, api, expect, onNextPost, signIn, test, threadOf, untilState } from './support/test.ts'

test.use({ program: 'real' })
const claude = { provider: anthropicAt('https://api.anthropic.com'), key: 'planted-claude-90aa', model: CLAUDE }
const says = (page: Page, id = 'glm-5.4') => page.locator(`[data-model="${id}"] [data-test-says]`)

test('every result of the test is said in plain words, and "works" needs a real call', async ({ page, site, outside }) => {
  await signIn(page, site)
  await saveProvider(page)
  await page.goto('/settings/models')
  await expect(says(page)).toHaveText('Not tested yet.')
  const button = page.getByRole('button', { name: 'Test GLM-5.4' })
  for (const [ping, result, words] of [
    [{ calls: [{ name: 'ping', args: {} }] }, 'works', 'z.ai answered a real call, and GLM-5.4 used a tool.'], [{ text: 'Hello' }, 'no_tools', 'GLM-5.4 answers, but cannot use tools. So it cannot be an agent.'],
    [{ status: 401 }, 'key', 'z.ai did not accept the key.'], [{ status: 429, code: '1113' }, 'credit', 'the account has no credit left or its plan does not allow this call. (code 429)'],
    [{ status: 404, text: 'model not found' }, 'model', 'z.ai does not know the model ID of GLM-5.4.'], [{ status: 404, html: 'x' }, 'address', 'There is no such service at the address of z.ai.'],
    [{ status: 429 }, 'busy', 'too many requests now'], [{ status: 500 }, 'failing', 'failed while it answered'], [{ status: 400 }, 'other', 'not in a way that Corpo can use'], [{ text: 'x', finish: 'length' }, 'too_long', 'used up the whole test answer'],
  ] as [Reply, string, string][]) {
    outside!.zai.state.ping = ping
    const before = outside!.zai.pings.length
    await button.click()
    await expect(page.locator('[data-model="glm-5.4"]')).toHaveAttribute('data-result', result)
    await expect(says(page)).toContainText(words)
    expect(outside!.zai.pings.length).toBeGreaterThan(before)
  }
  // A lost answer can be asked for again.
  await onNextPost(page, '**/test', r => r.abort())
  await button.click()
  await expect(page.locator('[data-model] [role=alert]')).toContainText('It is saved, but the test did not run.')
  await page.locator('[data-model]').getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('[data-model] [role=alert]')).toHaveCount(0)
  await outside!.close()
  await button.click()
  await expect(says(page)).toContainText('z.ai could not be reached.')
})

test('says why it is not known, or not true, that a model reads pictures', async ({ page, site, outside }) => {
  await signIn(page, site)
  await saveProvider(page)
  await page.goto('/settings/models')
  const reads = page.locator('[data-reads-pictures]')
  const why = page.locator('[data-picture-says]')
  await expect(reads).toHaveText('Reads pictures: not known yet')
  await expect(why).toHaveCount(0)
  const { state } = outside!.zai
  for (const [colour, answer, words] of [
    [{ status: 400, code: '1210', text: 'Invalid <b>picture</b>' }, 'no', /^z\.ai refused a picture \(code 400\): "1210: Invalid <b>picture<\/b> /],
    [{ text: 'Gold, navy and crimson.' }, 'not known yet', /^It was shown yellow, blue and red stripes, and answered: "Gold, navy and crimson\."$/],
    [{ text: 'I cannot see a picture.' }, 'no', /answered: "I cannot see a picture\."$/],
    [{ text: 'Yellow, blue, red.' }, 'yes', null],
  ] as [Reply, string, RegExp | null][]) {
    state.colour = colour
    await page.getByRole('button', { name: 'Test GLM-5.4' }).click()
    await expect(reads).toHaveText(`Reads pictures: ${answer}`)
    if (words) await expect(why).toHaveText(words)
    else await expect(why).toHaveCount(0)
    await expect(page.locator('main')).not.toContainText(KEYS.zai)
    if (process.env.SHOT && answer === 'no') await page.screenshot({ path: `${process.env.SHOT}/picture-says.png` })
  }
})

test('a new address needs the key again, and a field that is missing is named', async ({ page, site, outside }) => {
  await signIn(page, site)
  await saveProvider(page)
  await page.goto('/settings/models')
  await page.getByRole('button', { name: 'Change z.ai' }).click()
  await expect(page.locator('#p-key-note')).toContainText('Leave it empty to keep the saved key.')
  await page.getByLabel('Address').fill('https://api.openai.com/v1')
  await expect(page.locator('#p-key-note')).toContainText('A key belongs to one address and one format.')
  const save = page.locator('[data-form] [type=submit]')
  const wrong = page.locator('[data-form] [role=alert]')
  await save.click()
  await expect(wrong).toContainText('Type the key again')
  await page.getByLabel('Address').fill('http://api.example.com/v1')
  await page.locator('#p-key').fill('planted-other-41')
  await save.click()
  await expect(wrong).toContainText('Plain http is only for this machine')
  await page.getByLabel('Address').fill('https://api.openai.com/v1')
  await page.locator('#p-key').fill('planted-other-41')
  await save.click()
  await expect(page.locator('[data-form]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Test GLM-5.4' }).click()
  await expect(says(page)).toContainText('answered a real call')
  expect(outside!.openai.headers.every(h => h.authorization === 'Bearer planted-other-41')).toBe(true)
  expect(outside!.zai.headers).toEqual([])

  await page.getByRole('button', { name: 'Add a provider' }).click()
  await page.getByLabel('Service', { exact: true }).selectOption('OpenRouter')
  await expect(page.getByLabel('Address')).toHaveValue('https://openrouter.ai/api/v1')
  for (const [label, text, words] of [['Model ID', 'x', 'Type how many tokens the model can read'], ['Can read at once, in tokens', '100,000', 'Type how many tokens the longest answer'], ['Longest answer, in tokens', '8,000', 'Choose whether each call has a price.']] as const) {
    await page.getByLabel(label, { exact: true }).fill(text)
    await save.click()
    await expect(wrong).toContainText(words)
  }
  // The format decides which services there are, and what they are filled with.
  await page.getByRole('button', { name: 'Anthropic format' }).click()
  await expect(page.locator('[data-form] [aria-pressed=true]')).toHaveText(['Anthropic format'])
  await expect(page.getByLabel('Service', { exact: true }).locator('option')).toHaveText(['Choose one', 'Anthropic', 'DeepSeek', 'Ollama on this machine', 'Other'])
  await page.getByLabel('Service', { exact: true }).selectOption('Ollama on this machine')
  await expect(page.getByLabel('Address')).toHaveValue('http://localhost:11434')
  await expect(page.locator('[data-price-note]')).toContainText('not measured')
  await expect(page.locator('[data-form] [aria-pressed=true]')).toHaveText(['Anthropic format', 'No price for each call'])
})

test('two agents think with different providers, and one in use cannot be removed', async ({ page, site, outside }) => {
  const id = await ready(page, site)
  await send<NewProviderAnswer>(page, '/api/providers', claude)
  await page.goto('/settings/models')
  await page.getByLabel('Model of Researcher').selectOption('Claude Test, Claude House')
  await expect.poll(async () => (await theModels(page)).uses.filter(u => u.choice).map(u => u.agent.name)).toEqual(['Researcher'])
  await expect(page.locator('[data-agent-spend=Researcher]')).toContainText('claude-test')
  await send(page, `/api/projects/${id}/posts`, { text: 'Compare the tools' })
  await untilState(page, SECOND, 'needs_you')
  expect([outside!.zai, outside!.anthropic].map(f => [...new Set(f.requests.map(roleOf))].sort())).toEqual([['coordinator', 'manager'], ['researcher']])

  await page.getByRole('button', { name: 'Remove Claude House' }).click()
  await page.getByRole('button', { name: 'Yes, remove it' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('A model of Claude House is in use: Researcher.')
  await page.getByRole('button', { name: 'Keep it' }).click()
  // A choice that does not arrive is not shown as made.
  await onNextPost(page, '**/api/models/choose', r => r.abort())
  await page.getByLabel('Model of Researcher').selectOption('')
  await expect(page.locator('[data-name="By agent"] [role=alert]')).toContainText('Not saved.')
  await expect(page.getByLabel('Model of Researcher').locator('option:checked')).toHaveText('Claude Test, Claude House')
  await page.locator('[data-name="By agent"]').getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByLabel('Model of Researcher').locator('option:checked')).toHaveText('Default, GLM-5.4')
  await page.getByRole('button', { name: 'Remove Claude House' }).click()
  await page.getByRole('button', { name: 'Yes, remove it' }).click()
  await expect(page.locator('[data-provider="Claude House"]')).toHaveCount(0)

  // Without its key nobody works, and the page says so.
  await page.getByRole('button', { name: 'Remove the key of z.ai' }).click()
  await expect(page.locator('[data-stops]')).toContainText('stops before its next step')
  await page.getByRole('button', { name: 'Yes, remove it' }).click()
  await expect(page.locator('[data-model-off]')).toContainText('No agent can work now')
  await page.goto(`/projects/${id}`)
  await expect(page.locator('[data-add-key]')).toBeVisible()
})

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`without a price no page shows $0.00 on a ${size}`, async ({ page, site }) => {
    test.setTimeout(150_000)
    await page.setViewportSize(viewport)
    await signIn(page, site)
    await send(page, '/api/providers', { provider: anthropicAt('https://api.anthropic.com'), key: KEYS.zai, model: { ...PLAIN, price: null } })
    const id = await makeProject(page)
    const check = async (path: string) => {
      await page.goto(path)
      await expect(page.locator('main')).toBeVisible()
      await expect(page.locator('[data-loading]')).toHaveCount(0)
      // Every step is opened, because each one tells what it cost.
      for (const b of await page.locator('[data-kind] > button[aria-expanded=false]').all()) if (await b.isVisible()) await b.click()
      expect(await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[title], [aria-label]')].map(e => `${e.getAttribute('title')} ${e.getAttribute('aria-label')}`).join()), path).not.toMatch(/\$0(\.0+)?(?![.\d])/)
    }
    const PAGES = ['/settings/models', '/settings/limits', `/projects/${id}`]
    for (const p of PAGES) await check(p)
    await send(page, `/api/projects/${id}/posts`, { text: 'Compare the tools' })
    await untilState(page, SECOND, 'needs_you')
    for (const p of [...PAGES, (await threadOf(page, FIRST)).path, (await threadOf(page, SECOND)).path, '/needs']) await check(p)
    await page.goto((await threadOf(page, FIRST)).path)
    await expect(page.locator('[data-field=money]').filter({ visible: true }).first()).toHaveText('cost not measured')
    await page.goto('/settings/models')
    await expect(page.locator('[data-fact="Spent today"]')).toHaveText('not measured')
    await expect(page.locator('[data-today=spent]')).toHaveText('Spent: not measured')
    await page.goto('/settings/limits')
    await expect(page.locator('[data-not-measured]')).toContainText('The time and token limits still do.')
    expect((await api<{ asOf: string; today: { measured: string } }>(page, '/api/limits')).today.measured).toBe('none')
  })
}
