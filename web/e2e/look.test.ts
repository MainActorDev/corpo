// Measured on every screen and state, in both sizes and both themes. The rules are those of sketches/003-technical/src/check.
import type { AgentAnswer, AgentsAnswer } from '../../server/src/api-types.ts'
import { send } from './support/company.ts'
import { look } from './support/look.ts'
import { FIRST, LAPTOP, PHONE, SECOND, api, expect, onNextPost, signIn, test, threadOf, untilState } from './support/test.ts'

for (const [size, viewport] of [['laptop', LAPTOP], ['tablet', { width: 768, height: 1024 }], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    test('every screen of the demo', async ({ page, site }) => {
      test.setTimeout(120_000)
      await page.goto('/sign-in')
      await look(page, 'sign-in')
      await page.getByRole('button', { name: 'Continue' }).click()
      await expect(page.locator('[role=alert]')).toHaveText(/password/)
      await look(page, 'sign-in, problem')
      await page.getByLabel('Password', { exact: true }).fill('x')
      await page.getByRole('button', { name: 'Continue' }).click()
      await look(page, 'code')
      await page.getByRole('button', { name: 'Use a backup code' }).click()
      await look(page, 'backup code')
      await signIn(page, site)
      const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
      await untilState(page, SECOND, 'needs_you')

      for (const [what, path, there] of [
        ['project', first.project, '[data-entry] [data-file]'], ['projects', '/projects', '[data-row]'], ['finished thread', first.path, '[data-finished]'], ['thread with a question', second.path, '[data-need]'],
        ['Needs you', '/needs', '[data-need]'], ['not found', '/none', '[data-not-found]'], ['no such thread', `${first.project}/none`, '[data-not-found]'],
        ['file', `${first.path}?file=${(await first.answer()).files[0]!.versionId}`, '[data-markdown]'],
      ] as const) {
        await page.goto(path)
        if (what === 'projects' && size === 'tablet') await page.getByRole('button', { name: 'Show projects and threads' }).click()
        await page.locator(there).filter({ visible: true }).first().waitFor()
        await look(page, what)
      }
      await page.getByRole('button', { name: 'Raw text' }).click()
      await look(page, 'raw file')

      for (const t of [first, second]) {
        await page.goto(t.path)
        await page.locator('[data-steps]').waitFor()
        for (const b of await page.locator('[data-step] > button').all()) await b.click()
        await look(page, 'open steps')
      }
      await page.locator('[data-panel] [data-composer] textarea').fill('A note')
      await onNextPost(page, '**/posts', r => r.abort())
      await page.locator('[data-panel] [data-composer] textarea').press('Enter')
      await expect(page.locator('[data-composer] [role=alert]')).toBeVisible()
      await look(page, 'failed send')
      await page.locator('[data-composer]').getByRole('button', { name: 'Try again' }).click()
      await expect(page.locator('[data-delivery]')).toBeVisible()
      await look(page, 'own message')
      await page.getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await look(page, 'stop dialog')
      await page.keyboard.press('Escape')

      await page.goto('/needs')
      await page.locator('[data-account]').click()
      await expect(page.getByRole('menu')).toBeVisible()
      await look(page, 'account menu')
      await page.keyboard.press('Escape')
      await onNextPost(page, '**/answer', r => r.abort())
      await page.getByRole('button', { name: 'Developers' }).click()
      await expect(page.locator('[data-need] [role=alert]')).toBeVisible()
      await look(page, 'failed answer')
      await page.goto(size === 'phone' ? '/projects' : first.project)
      if (size === 'tablet') await page.getByRole('button', { name: 'Show projects and threads' }).click()
      await page.locator('[data-filter]').click()
      await expect(page.getByRole('menu')).toBeVisible()
      await look(page, 'filter menu')
      await page.keyboard.press('Escape')

      await page.goto(second.path)
      await page.locator('[data-need]').waitFor()
      await site.stop()
      await expect(page.locator('[data-offline]')).toBeVisible()
      await look(page, 'connection lost')
    })

    test.describe(() => {
      test.use({ hold: 1 })
      test('while an agent works', async ({ page, site }) => {
        await signIn(page, site)
        const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
        await page.goto(second.path)
        await page.locator('[data-waits]').waitFor()
        await look(page, 'thread not started')
        await page.goto(first.project)
        await page.locator('[data-live]').waitFor()
        await look(page, 'project at work')
        await page.goto(first.path)
        await page.locator('[data-steps]').waitFor()
        await look(page, 'thread at work')
        await page.getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true }).click()
        await page.getByRole('button', { name: 'Stop the task' }).click()
        await expect(page.locator('[data-finished]')).toBeVisible()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await look(page, 'stopped thread')
        await page.goto(second.path)
        await expect(page.locator('[data-waits]')).toContainText('will not come')
        await look(page, 'thread that cannot start')
      })
    })

    test('the company, an agent and the hiring', async ({ page, site }) => {
      test.setTimeout(180_000)
      const open = async (path: string, there: string) => {
        await page.goto(path)
        await page.locator(there).first().waitFor()
        await expect(page.locator('[data-loading]')).toHaveCount(0)
      }
      const press = (name: string) => page.getByRole('button', { name, exact: true }).click()
      const name = page.getByLabel('Name', { exact: true })
      const agents = async () => (await api<AgentsAnswer>(page, '/api/agents')).agents
      await signIn(page, site)
      await untilState(page, SECOND, 'needs_you')
      const id = async (who: string) => (await agents()).find(a => a.name === who)!.id
      const researcher = await id('Researcher')
      await open('/company', '[data-company]')
      await look(page, 'company')
      await open(`/company/${researcher}`, '[data-profile]')
      await press('What Corpo adds')
      await look(page, 'an agent')
      await press('Show version 1')
      await page.locator('[data-old-version] pre').waitFor()
      await look(page, 'an old version')
      await page.keyboard.press('Escape')
      await press('Go back to version 2')
      await expect(page.getByRole('dialog')).toBeVisible()
      await look(page, 'go back to a version')
      await page.keyboard.press('Escape')
      await page.locator('[data-more]').click()
      await expect(page.getByRole('menu')).toBeVisible()
      await look(page, 'menu of an agent')
      await page.keyboard.press('Escape')
      await press('Edit')
      for (const k of ['Time', 'Tokens', 'Money']) await page.getByRole('combobox', { name: `${k} for one task` }).selectOption('own')
      await look(page, 'an agent being changed')
      await name.fill('designer')
      await press('Save')
      await expect(page.locator('[data-field=name] [role=alert]')).toBeVisible()
      await look(page, 'a taken name')
      const { agent: a } = await api<AgentAnswer>(page, `/api/agents/${researcher}`)
      await send(page, `/api/agents/${a.id}`, { basedOn: a.version, name: a.name, about: a.about, prompt: 'Another.', department: a.department, maxOutputTokens: a.maxOutputTokens, limits: a.limits })
      await name.fill('Finder')
      await press('Save')
      await expect(page.locator('[data-conflict]')).toBeVisible()
      await look(page, 'changed in the meantime')
      await page.getByRole('link', { name: 'Back to Company' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await look(page, 'leave without saving')
      await press('Leave')
      await expect(page).toHaveURL(/\/company$/)
      await open(`/company/${await id('Copywriter')}`, '[data-paused]')
      await look(page, 'a paused agent')
      await open('/company/none', '[data-not-found]')
      await look(page, 'no such agent')
      await open('/company/hire', '[data-hire]')
      await look(page, 'hire')
      await page.locator('[data-choice=own]').click()
      await press('More')
      await press('Hire')
      await expect(page.locator('[data-field=name] [role=alert]')).toBeVisible()
      await look(page, 'hire, with something missing')

      // Long names, the longest instructions and thirty agents.
      const long = 'W'.repeat(57)
      const make = (n: number, prompt = 'x') => send<{ agentId: string }>(page, '/api/agents', {
        name: `${long} ${n}`, about: 'x'.repeat(200), prompt, department: 'D'.repeat(40), limits: { ms: null, tokens: null, micros: 100_000_000 }, modelId: null, plugins: ['web-search'],
      })
      const { agentId } = await make(9, `${'A line that is written many times. '.repeat(570)}\n${'y'.repeat(20_000)}`)
      for (let n = (await agents()).length; n < 30; n++) await make(n + 10)
      await open(`/company?joined=${agentId}`, '[data-joined]')
      await expect(page.locator('[data-agent-row]')).toHaveCount(30)
      await look(page, 'thirty agents')
      await open(`/company/${agentId}`, '[data-profile]')
      await look(page, 'an agent with a lot of text')
      await page.locator('[data-more]').click()
      await page.getByRole('menuitem', { name: 'Remove' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await look(page, 'remove an agent')
      await page.keyboard.press('Escape')
      await press('Edit')
      await look(page, 'a lot of text being changed')
      await open(`/company/hire?from=${agentId}`, '[data-hire]')
      await expect(name).toHaveValue(long + ' 2')
      await look(page, 'a copy with a lot of text')
    })

    test.describe(() => {
      test.use({ hold: 1 })
      test('a thread that works with older instructions', async ({ page, site }) => {
        await signIn(page, site)
        const thread = await threadOf(page, FIRST)
        await page.goto(thread.path)
        await page.locator('[data-steps]').waitFor()
        const { agent: a } = await api<AgentAnswer>(page, `/api/agents/${(await thread.answer()).task!.agent.id}`)
        await send(page, `/api/agents/${a.id}`, { basedOn: a.version, name: a.name, about: a.about, prompt: 'Another.', department: a.department, maxOutputTokens: a.maxOutputTokens, limits: a.limits })
        await expect(page.locator('[data-old-instructions]')).toContainText('Works with version 3 of the instructions. The newest is 4.')
        await look(page, 'thread with older instructions')
      })
    })

    test.describe(() => {
      test.use({ program: 'odd' })
      test('strange content', async ({ page, site }) => {
        await signIn(page, site)
        await untilState(page, 'Write strange files', 'done')
        const t = await threadOf(page, 'Write strange files')
        const { files } = await t.answer()
        for (const f of files) {
          await page.goto(`${t.path}?file=${f.versionId}`)
          await page.locator('[data-markdown], [data-raw]').first().waitFor()
          await look(page, f.path)
        }
        await page.goto(t.path)
        await page.locator('[data-steps]').waitFor()
        for (const b of await page.locator('[data-step] > button').all()) await b.click()
        await look(page, 'open steps with strange content')
        await page.goto((await threadOf(page, 'Work without a model')).path)
        await page.locator('[data-need]').waitFor()
        await look(page, 'question of the engine')
      })
    })

    test.describe(() => {
      test.use({ account: false })
      test('no account', async ({ page }) => {
        await page.goto('/')
        await page.locator('[data-no-account]').waitFor()
        await look(page, 'no account')
      })
    })
  })
}

test('nothing moves when the reader asked for that', async ({ page, site }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  await page.goto((await threadOf(page, SECOND)).path)
  await page.locator('[data-need]').waitFor()
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
})
