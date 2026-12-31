// The backup model on the pages: who has which one, what a thread says when it goes on, the rest after a failure, and the question about both.
import type { Page } from '@playwright/test'
import type { AgentAnswer, NewProviderAnswer } from '../../server/src/api-types.ts'
import { CLAUDE, anthropicAt } from '../../server/test/support/models.ts'
import { ready, saveProvider, send, theModels } from './support/company.ts'
import { inDatabase } from './support/hostile.ts'
import { keyboard } from './support/keyboard.ts'
import { roleOf, story } from './support/outside.ts'
import { agentId } from './support/skills.ts'
import { FIRST, LAPTOP, PHONE, SECOND, api, entry, expect, signIn, test, threadOf, untilState } from './support/test.ts'

const seen = (page: Page, what: string) => page.locator(what).filter({ visible: true })
const picked = (page: Page, label: string) => page.getByLabel(label, { exact: true }).locator('option:checked')
const agentOf = async (page: Page, name: string) => (await api<AgentAnswer>(page, `/api/agents/${await agentId(page, name)}`)).agent
const useOf = async (page: Page, name: string) => (await theModels(page)).uses.find(u => u.agent.name === name)!
const modelNamed = async (page: Page, name: string) => (await theModels(page)).models.find(m => m.name === name)!
/** A page that was loaded again has lost this. */
const mark = (page: Page) => page.evaluate(() => { (window as unknown as { mark?: number }).mark = 1 })
const marked = (page: Page) => page.evaluate(() => (window as unknown as { mark?: number }).mark)
/** z.ai with GLM-5.4 for everyone, and Claude House as the second one. Nothing is chosen as the backup. */
async function two(page: Page): Promise<{ claude: string }> {
  await saveProvider(page)
  return { claude: (await send<NewProviderAnswer>(page, '/api/providers', { provider: anthropicAt('https://api.anthropic.com'), key: 'planted-claude-90aa', model: CLAUDE })).modelId! }
}

test.describe('the choice', () => {
  test.use({ program: 'real' })

  test('one backup for everyone and another for one agent, on every open page and after a reload', async ({ page, site, context }) => {
    await signIn(page, site)
    await saveProvider(page)
    await page.goto('/settings/models')
    // One model alone can have no backup.
    const row = page.locator('[data-name="Backup model"]')
    await expect(row).toContainText('For that you need a second model.')
    await row.getByRole('button', { name: 'Add a second model' }).click()
    await expect(page.locator('[data-form]')).toBeVisible()
    const { claude } = await two(page)
    await expect(page.getByLabel('Backup model for all')).toBeVisible()
    await expect(row).toContainText('It goes on when the first model has no credit, does not accept the key, is too busy or cannot be reached.')
    await expect(page.locator('[data-both-prices]')).toHaveCount(0)

    const other = await context.newPage()
    await other.goto('/settings/models')
    const profile = await context.newPage()
    await profile.goto(`/company/${await agentId(page, 'Researcher')}`)
    await expect(picked(profile, 'Backup model for Researcher')).toHaveText('The same as everyone (none)')
    for (const p of [other, profile]) await mark(p)
    await page.getByLabel('Backup model for all').selectOption(claude)
    await expect(page.locator('[data-both-prices]')).toContainText(/GLM-5\.4: \$1\.40 in, \$4\.40 out\s*Claude Test: \$2\.00 in, \$10\.00 out/)
    await expect(picked(other, 'Backup model for all')).toHaveText('Claude Test, Claude House')
    await expect(picked(profile, 'Backup model for Researcher')).toHaveText('The same as everyone (Claude Test)')
    // Its own first model is not offered.
    await expect(profile.getByLabel('Backup model for Researcher').locator('option')).toHaveText(['The same as everyone (Claude Test)', 'None', 'Claude Test, Claude House'])
    // What an agent has is changed only on its page, and a second open one shows it.
    await expect(page.getByLabel('Backup model for Researcher')).toHaveCount(0)
    const again = await context.newPage()
    await again.goto(profile.url())
    await expect(picked(again, 'Backup model for Researcher')).toHaveText('The same as everyone (Claude Test)')
    await profile.getByLabel('Backup model for Researcher').selectOption('none')
    await expect(picked(again, 'Backup model for Researcher')).toHaveText('None')
    await again.getByLabel('Backup model for Researcher').selectOption(claude)
    await expect(picked(profile, 'Backup model for Researcher')).toHaveText('Claude Test, Claude House')
    expect(await useOf(page, 'Researcher')).toMatchObject({ backup: claude, backupNow: claude })
    expect([await marked(other), await marked(profile)]).toEqual([1, 1])
    await page.reload()
    await expect(picked(page, 'Backup model for all')).toHaveText('Claude Test, Claude House')
    await again.reload()
    await expect(picked(again, 'Backup model for Researcher')).toHaveText('Claude Test, Claude House')

    // An agent whose first model is its backup has none, and its page says so.
    await page.getByLabel('Model of Researcher', { exact: true }).selectOption(claude)
    await expect(profile.locator('[data-no-backup]')).toHaveText('Its backup would be its own model, so it has none.')
    // The same for everyone: it helps only the others.
    await page.getByLabel('Default model for all').selectOption(claude)
    await expect(row).toContainText('This one is also the default, so it helps only agents with another model.')
    await expect(page.locator('[data-both-prices]')).toHaveCount(0)

    // A model without a price says so, and is not blocked.
    const glm = await modelNamed(page, 'GLM-5.4')
    await page.getByLabel('Default model for all').selectOption(glm.id)
    const { price: _price, ...rest } = CLAUDE
    await send(page, `/api/models/${claude}`, { model: { ...rest, price: null } })
    await expect(page.locator('[data-both-prices]')).toContainText('Claude Test: no price for each call')
  })

  test('a refused choice goes back to the old one, and a model that is a backup is not removed', async ({ page, site, outside }) => {
    await signIn(page, site)
    const { claude } = await two(page)
    outside!.anthropic.state.ping = { text: 'Hello' }
    await send(page, `/api/models/${claude}/test`)
    const words = 'The model Claude Test cannot use tools, so it cannot be an agent.'
    await page.goto('/settings/models')
    await page.getByLabel('Backup model for all').selectOption(claude)
    await expect(page.locator('[data-name="By agent"] [role=alert]')).toContainText(`Not saved. ${words}`)
    await expect(picked(page, 'Backup model for all')).toHaveText('None')
    await page.goto(`/company/${await agentId(page, 'Researcher')}`)
    await page.getByLabel('Backup model for Researcher').selectOption(claude)
    await expect(page.locator('[data-name=Model] [role=alert]')).toHaveText(words)
    await expect(picked(page, 'Backup model for Researcher')).toHaveText('The same as everyone (none)')

    outside!.anthropic.state.ping = { calls: [{ name: 'ping', args: {} }] }
    await send(page, `/api/models/${claude}/test`)
    await page.getByLabel('Backup model for Researcher').selectOption(claude)
    await expect(page.locator('[data-name=Model] [role=alert]')).toHaveCount(0)
    await expect.poll(async () => (await useOf(page, 'Researcher')).backup).toBe(claude)
    await send(page, '/api/models/choose-backup', { agentId: null, backup: claude })
    await page.goto('/settings/models')
    await page.getByRole('button', { name: 'Remove Claude Test' }).click()
    await page.getByRole('button', { name: 'Yes, remove it' }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Claude Test is in use: the default backup, the backup of Researcher. Choose another model there first.')
    await page.getByRole('button', { name: 'Keep it' }).click()

    // Without the key of the first model the backup still works, so no page says that nobody can.
    await send(page, `/api/providers/${(await modelNamed(page, 'GLM-5.4')).providerId}/key/remove`)
    await expect(page.locator('[data-key=removed]')).toBeVisible()
    await expect(page.locator('[data-model-off]')).toHaveCount(0)
    await send(page, '/api/models/choose-backup', { agentId: null, backup: 'none' })
    await expect(page.locator('[data-model-off]')).toBeVisible()
  })

  test('hiring with a backup, a copy, an old draft, and one model for both', async ({ page, site }) => {
    await signIn(page, site)
    const { claude } = await two(page)
    const backup = page.getByLabel('Backup model', { exact: true })
    const hire = page.getByRole('button', { name: 'Hire', exact: true })
    await page.goto('/company/hire')
    await expect(picked(page, 'Backup model')).toHaveText('The same as everyone (none)')
    await backup.selectOption(claude)
    await page.reload()
    await expect(picked(page, 'Backup model')).toHaveText('Claude Test, Claude House')
    await page.getByLabel('Model', { exact: true }).selectOption(claude)
    const twice = page.locator('[data-review-backup] [role=alert]')
    await expect(twice).toHaveText('It already thinks with Claude Test, so that cannot be the backup too. Choose another model.')
    await hire.click()
    await expect(backup).toBeFocused()
    await expect(page).toHaveURL(/\/hire$/)
    await page.getByLabel('Model', { exact: true }).selectOption('')
    await expect(twice).toHaveCount(0)
    await hire.click()
    await expect(page.locator('[data-joined=Copywriter]')).toBeVisible()
    expect(await agentOf(page, 'Copywriter')).toMatchObject({ backup: claude, backupName: 'Claude Test', model: { own: false } })

    await page.goto(`/company/hire?from=${await agentId(page, 'Copywriter')}`)
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Copywriter 2')
    await expect(picked(page, 'Backup model')).toHaveText('Claude Test, Claude House')
    await hire.click()
    await expect(page.locator('[data-joined="Copywriter 2"]')).toBeVisible()
    expect((await agentOf(page, 'Copywriter 2')).backup).toBe(claude)

    // Written before there were backups.
    await page.goto('/company/hire')
    await page.getByLabel('Name', { exact: true }).fill('Old Draft')
    await page.evaluate(() => {
      const key = 'corpo.typed:hire'
      const kept = JSON.parse(sessionStorage.getItem(key)!) as { from: { backup?: string }, now: { backup?: string } }
      delete kept.from.backup
      delete kept.now.backup
      sessionStorage.setItem(key, JSON.stringify(kept))
    })
    await page.reload()
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Old Draft')
    await expect(picked(page, 'Backup model')).toHaveText('The same as everyone (none)')
    await hire.click()
    await expect(page.locator('[data-joined="Old Draft"]')).toBeVisible()
    expect((await agentOf(page, 'Old Draft')).backup).toBe('same')
  })

  test('choosing with the keyboard alone', async ({ page, site }) => {
    await signIn(page, site)
    const { claude } = await two(page)
    const { hidden, tabTo } = keyboard(page, 90)
    await page.goto('/settings/models')
    await page.getByLabel('Backup model for all').waitFor()
    await tabTo('Backup model for all')
    await page.keyboard.press('C')
    await expect.poll(async () => (await theModels(page)).defaultBackup).toBe(claude)
    await page.goto(`/company/${await agentId(page, 'Researcher')}`)
    await page.getByLabel('Backup model for Researcher').waitFor()
    await tabTo('Backup model for Researcher')
    await page.keyboard.press('N')
    await expect.poll(async () => (await useOf(page, 'Researcher')).backup).toBe('none')
    await expect(page.getByLabel('Backup model for Researcher')).toBeFocused()
    await page.goto('/company/hire')
    await page.locator('[data-review-backup]').waitFor()
    await tabTo('Backup model')
    await page.keyboard.press('C')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await expect(page.getByRole('button', { name: 'Hire', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-joined=Copywriter]')).toBeVisible()
    expect((await agentOf(page, 'Copywriter')).backup).toBe(claude)
    expect(hidden).toEqual([])
  })
})

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport, hold: 2, strict: true })
    test('the first model fails during a task, and the thread says who goes on and why', async ({ page, site }) => {
      await signIn(page, site)
      const t = await threadOf(page, FIRST)
      await page.goto(t.path)
      await expect(page.locator('[data-kind=tool]').first()).toBeVisible()
      await expect(page.locator('[data-on-backup]')).toHaveCount(0)
      const now = seen(page, '[data-model-now]')
      await expect(now).toHaveText('demo-script')
      // While one model did all of it, no line names it.
      await expect(page.locator('[data-step-model]')).toHaveCount(0)
      await mark(page)
      await expect(page.locator('[data-step][data-kind=model]')).toHaveCount(3)
      // The call that has started still works, the next one fails.
      site.fail('credit')
      site.hold(4)
      await expect(seen(page, '[data-on-backup]')).toHaveText('On its backup model Demo backup. No credit at Demo.')
      await expect(now).toHaveText('Demo backup')
      const notice = page.locator('[data-kind=notice]')
      await expect(notice).toContainText('No credit at Demo, so Demo backup goes on.')
      await expect(notice.locator('svg.lucide-arrow-right-left')).toBeVisible()
      if (size === 'laptop') await expect(entry(page, FIRST).locator('[data-runline]')).toContainText('Demo backup')
      const names = page.locator('[data-step][data-kind=model] [data-step-model]')
      await expect(names).toHaveText(['Demo script', 'Demo script', 'Demo script', 'Demo script', 'Demo backup', 'Demo backup'])
      site.go()
      await untilState(page, FIRST, 'done')
      await expect(page.locator('[data-finished]')).toBeVisible()
      await expect(page.locator('[data-on-backup]')).toHaveCount(0)
      await expect(names).toHaveText([...Array<string>(4).fill('Demo script'), ...Array<string>(3).fill('Demo backup')])
      const last = page.locator('[data-step][data-kind=model]').last()
      await last.locator('button').first().click()
      await expect(last.locator('[data-called]')).toHaveText('Model: Demo backup')
      expect(await marked(page)).toBe(1)
    })
  })
}

test.describe('the rest', () => {
  test.use({ hold: 0 })
  test('the next task starts with the backup, and Settings shows the rest until its time is over', async ({ page, site, context }) => {
    await signIn(page, site)
    const settings = await context.newPage()
    await settings.goto('/settings/models')
    const line = settings.locator('[data-model="demo-script"] [data-rests]')
    await expect(settings.locator('[data-model="demo-script"]')).toBeVisible()
    await expect(line).toHaveCount(0)
    await mark(settings)
    site.fail('credit')
    site.go()
    await expect(line).toHaveText(/^Rests until \d\d:\d\d: no credit\. New tasks start with their backup\.$/)
    await untilState(page, SECOND, 'needs_you')
    expect(await marked(settings)).toBe(1)
    await expect(settings.locator('[data-model="demo-backup"] [data-rests]')).toHaveCount(0)
    await page.goto((await threadOf(page, SECOND)).path)
    await expect(page.locator('[data-kind=notice]')).toContainText('Demo script rests for a while after a failure, so Demo backup does this task.')
    await expect(seen(page, '[data-on-backup]')).toHaveText('On its backup model Demo backup. Demo script rests for a while after a failure.')

    // While both rest, a new task starts with its first model again.
    const first = await modelNamed(page, 'Demo script')
    inDatabase(site.dir, db => db.prepare('update model set rest=(select rest from model where id=?)').run(first.id))
    await settings.reload()
    await expect(line).toHaveText(/no credit\.$/)
    inDatabase(site.dir, db => db.prepare('update model set rest=null where id<>?').run(first.id))

    // Nobody waits half an hour for a test. No event tells the page about the end.
    inDatabase(site.dir, db => db.prepare(`update model set rest=json_set(rest,'$.until',?) where rest is not null`).run(Date.now() + 8000))
    await settings.reload()
    await expect(line).toBeVisible()
    await mark(settings)
    // The page asks once more when its stream opens. From here on it gets no new answer, so only its clock can end the line.
    await settings.route('**/api/models', r => r.abort())
    await expect(line).toBeVisible()
    await expect(line).toHaveCount(0)
    expect(await marked(settings)).toBe(1)
  })
})

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport, program: 'real' })
    test('when both fail there is one question with both names, and "Try again" goes back to the first', async ({ page, site, outside }) => {
      const broken = new Set(['glm-5.4', 'claude-test'])
      outside!.answer = r => roleOf(r) === 'researcher' && broken.has(r.model) ? { status: 402 } : story(r)
      const project = await ready(page, site)
      const { claude } = await two(page)
      await send(page, '/api/models/choose-backup', { agentId: null, backup: claude })
      await send(page, `/api/projects/${project}/posts`, { text: 'Compare the tools' })
      await untilState(page, FIRST, 'needs_you')
      await page.goto((await threadOf(page, FIRST)).path)
      const need = page.locator('[data-panel] [data-need]')
      await expect(need).toHaveCount(1)
      await expect(need).toContainText('Neither GLM-5.4 nor its backup Claude Test could go on. GLM-5.4: The account at z.ai has no credit left')
      await expect(need).toContainText('Claude Test: The account at Claude House has no credit left')
      await expect(need.locator('[data-to-models]')).toHaveAttribute('href', '/settings/models')
      await expect(seen(page, '[data-on-backup]')).toHaveText('On its backup model Claude Test. No credit at z.ai.')
      broken.clear()
      await need.getByRole('button', { name: 'Try again' }).click()
      await expect(page.locator('[data-kind=notice]').last()).toContainText('You chose "Try again", so GLM-5.4 is asked again.')
      await untilState(page, FIRST, 'done')
      await expect(page.locator('[data-on-backup]')).toHaveCount(0)
      await expect(page.locator('[data-step][data-kind=model] [data-step-model]').last()).toHaveText('GLM-5.4')
      expect((await modelNamed(page, 'GLM-5.4')).rest).toBeNull()
    })
  })
}

test.describe('strange names', () => {
  test.use({ hold: 1 })
  test('hostile text in the name of a model stays text on every page that shows it', async ({ page, site }) => {
    await signIn(page, site)
    const NAMES = ['<img src=x onerror="window.ran=1">, so <b>b</b> goes on.', '<svg onload="window.ran=1"></svg><script>ran=1</script>']
    for (const [i, { id, ...m }] of (await theModels(page)).models.entries()) {
      const { providerId: _provider, found: _found, readsPictures: _reads, pictureTest: _picture, lastTest: _last, rest: _rest, ...fields } = m
      await send(page, `/api/models/${id}`, { model: { ...fields, name: NAMES[i] } })
    }
    const check = async (path: string, there: string, name: string) => {
      await page.goto(path)
      await expect(seen(page, there).first()).toContainText(name)
      expect(await page.evaluate(() => [(window as unknown as { ran?: number }).ran, document.querySelectorAll('main :is(script, iframe, img, b, [onload], [onerror])').length]), path).toEqual([undefined, 0])
    }
    const t = await threadOf(page, FIRST)
    await page.goto(t.path)
    site.fail('unreachable')
    site.hold(3)
    await expect(seen(page, '[data-on-backup]')).toHaveText(`On its backup model ${NAMES[1]}. Demo cannot be reached.`)
    await check(t.path, '[data-kind=notice]', `Demo cannot be reached, so ${NAMES[1]} goes on.`)
    await check(t.project, '[data-runline]', NAMES[1]!)
    await check('/settings/models', '[data-both-prices]', NAMES[0]!)
    await check(`/company/${await agentId(page, 'Researcher')}`, '[data-name=Model]', NAMES[1]!)
    await check('/company/hire', '[data-review-backup]', NAMES[1]!)
  })
})
