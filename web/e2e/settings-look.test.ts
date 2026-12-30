// The new pages: measured like the others, and every button and link pressed.
import type { AgentsAnswer } from '../../server/src/api-types.ts'
import type { SearxReply } from '../../server/test/support/fakes.ts'
import { CLAUDE, PLAIN, anthropicAt } from '../../server/test/support/models.ts'
import { ready, saveKeys, say, send, makeProject, testModel, useTavily } from './support/company.ts'
import { look } from './support/look.ts'
import { SECOND, call, door, plays, roleOf, story, type Reply } from './support/outside.ts'
import { LAPTOP, PHONE, api, expect, onNextPost, signIn, test, untilState } from './support/test.ts'
import { pressAll, type Screen } from './support/walk.ts'

test.use({ program: 'real' })
const page403: SearxReply = (_req, res) => { res.writeHead(403).end() }
const pageOther: SearxReply = (_req, res) => { res.writeHead(200).end('x') }
const SETTINGS = ['profile', 'models', 'limits', 'secrets', 'appearance']

for (const [size, viewport] of [['laptop', LAPTOP], ['tablet', { width: 768, height: 1024 }], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    test('every new screen', async ({ page, site, outside, browser }) => {
      test.setTimeout(150_000)
      const open = async (path: string, there = 'main h2') => {
        await page.goto(path)
        await page.locator(there).filter({ visible: true }).first().waitFor()
        await expect(page.locator('[data-loading]')).toHaveCount(0)
      }
      await signIn(page, site)
      await open('/', '[data-add-key]')
      await look(page, 'first step')
      for (const s of SETTINGS) {
        await open(`/settings/${s}`)
        await look(page, `${s}, nothing saved`)
      }
      await open('/plugins/web-search', '[data-service-test=none]')
      await look(page, 'plugin with SearXNG, not tested')
      for (const [reply, name] of [
        [[{ url: 'https://a.example/' }], 'works'], [page403, 'json_off'], [{ blocked: [['google cse', 'x']] }, 'blocked'], [pageOther, 'not_searxng'],
      ] as [SearxReply, string][]) {
        outside!.searxng.state.find = () => reply
        await send(page, '/api/plugins/web-search/service/test')
        await expect(page.locator(`[data-service-test=${name}]`)).toBeVisible()
        await look(page, `search service ${name}`)
      }
      await page.getByLabel('Address of SearXNG').fill('http://search.example')
      await page.getByRole('button', { name: 'Save and test' }).click()
      await expect(page.locator('#service-wrong')).toBeVisible()
      await look(page, 'a wrong address')
      await useTavily(page)
      await open('/plugins/web-search', '[data-no-key]')
      await look(page, 'plugin without a key')
      await open('/projects', '[data-no-projects], main')
      await look(page, 'no projects')
      const id = await makeProject(page)
      await open(`/projects/${id}`, '[data-add-key]')
      await look(page, 'empty project without a key')

      await open('/settings/secrets')
      await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
      await page.locator('#key-value').fill('short')
      await page.locator('#key-value').press('Enter')
      await expect(page.locator('[data-key-form] [role=alert]')).toBeVisible()
      await look(page, 'a wrong key')
      await saveKeys(page)
      for (const [status, name] of [[200, 'works'], [401, 'refused'], [500, 'unclear']] as const) {
        outside!.tavily.state.usageStatus = status
        await send(page, '/api/keys/tavily/test')
        await expect(page.locator(`[data-secret=tavily] [data-result=${name}]`)).toBeVisible()
        await look(page, `key ${name}`)
      }
      await page.getByRole('button', { name: 'Remove the key of Tavily' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await look(page, 'remove a key')

      await open('/settings/models', '[data-provider]')
      for (const [ping, name] of [[{ text: 'x' }, 'no_tools'], [{ status: 401 }, 'key'], [{ status: 500 }, 'failing'], [{ calls: [{ name: 'ping', args: {} }] }, 'works']] as const) {
        outside!.zai.state.ping = ping as Reply
        await testModel(page)
        await expect(page.locator(`[data-result=${name}]`)).toBeVisible()
        await look(page, `model ${name}`)
      }
      await page.getByRole('button', { name: 'Add a provider' }).click()
      await page.getByRole('button', { name: 'Anthropic format' }).click()
      await page.getByLabel('Service', { exact: true }).selectOption('Anthropic')
      await page.getByLabel('Longest answer, in tokens').fill('many')
      await page.locator('[data-form] [type=submit]').click()
      await expect(page.locator('[data-form] [role=alert]')).toBeVisible()
      await look(page, 'a new provider, with something wrong')
      await page.getByRole('button', { name: 'Change z.ai' }).click()
      await look(page, 'change a provider')
      await page.getByRole('button', { name: 'Change GLM-5.4' }).click()
      await look(page, 'change a model')
      await page.getByRole('button', { name: 'Cancel' }).click()
      await page.getByRole('button', { name: 'Remove GLM-5.4' }).click()
      await page.getByRole('button', { name: 'Yes, remove it' }).click()
      await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
      await look(page, 'a model in use is not removed')
      const { providerId } = await send<{ providerId: string }>(page, '/api/providers', { provider: { ...anthropicAt('https://api.anthropic.com'), name: 'A provider with a name that is really quite long' }, key: 'planted-second', model: { ...PLAIN, price: null } })
      await send(page, '/api/models', { providerId, model: CLAUDE })
      await send(page, `/api/providers/${providerId}/key/remove`)
      await open('/settings/models', '[data-key=removed]')
      await look(page, 'two providers, one without its key')

      const reads = door()
      let turn = 0
      outside!.answer = async r => {
        if (roleOf(r) !== 'coordinator' || turn > 1) return story(r)
        if (turn++ === 0) await reads.wait()
        return plays({ coordinator: [call('ask_owner', { question: 'For which country?', choices: ['Indonesia', 'Germany'] }), story(r) as object] })(r)
      }
      await open(`/projects/${id}`, '[data-composer]')
      await say(page, 'Compare the tools, then write a brief')
      await expect(page.locator('[data-reading]')).toBeVisible()
      await look(page, 'coordinator reads')
      reads.open()
      await expect(page.locator('[data-coordinator] [data-need]')).toBeVisible()
      await look(page, 'coordinator asks')
      turn = 2
      outside!.answer = r => roleOf(r) === 'coordinator' ? plays({ coordinator: [call('ask_owner'), (story({ ...r, messages: r.messages.slice(0, 2) }) as object)] })(r) : story(r)
      await page.locator('[data-coordinator]').getByRole('button', { name: 'Indonesia' }).click()
      await untilState(page, SECOND, 'needs_you')
      await expect(page.locator('[data-finished-line]')).toBeVisible()
      await look(page, 'chat with a finished thread')
      await page.locator('[data-finished-file]').click()
      await page.locator('[data-open-file] [data-markdown]').waitFor()
      await look(page, 'file from the web')

      const other = await browser.newPage({ baseURL: site.origin })
      await signIn(other, site)
      await other.close()
      for (const s of SETTINGS) {
        await open(`/settings/${s}`)
        await look(page, s)
      }
      if (size === 'phone') {
        await open('/settings', '[data-sections]')
        await look(page, 'list of settings')
        await page.locator('[data-account]').click()
        await expect(page.getByRole('menu')).toBeVisible()
        await look(page, 'account menu on a phone')
      }
      await open('/settings/none', '[data-not-found]')
      await look(page, 'no such part of settings')
      await open('/settings/profile')
      await page.getByRole('button', { name: 'Sign out all others' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await look(page, 'sign out all others')
      await open('/settings/limits')
      await page.locator('[data-limit=dayMicros] input').fill('0.01')
      await page.locator('[data-limit=dayMicros] input').press('Enter')
      await onNextPost(page, '**/api/limits', r => r.abort())
      await page.getByRole('button', { name: 'More: Time for one task' }).click()
      await expect(page.getByRole('alert')).toHaveCount(2)
      await look(page, 'limits that are wrong')
      await open('/plugins/web-search')
      await look(page, 'plugin')
      await open('/projects/new')
      await look(page, 'new project, empty')
      await page.getByLabel('Goal').fill('A goal')
      await onNextPost(page, '**/api/projects', r => r.abort())
      await page.getByRole('button', { name: 'Create project' }).click()
      await expect(page.getByRole('alert')).toBeVisible()
      await look(page, 'new project, failed')
      await page.evaluate(() => document.documentElement.classList.add('large-chats'))
      await open(`/projects/${id}`, '[data-finished-line]')
      await page.evaluate(() => document.documentElement.classList.add('large-chats'))
      await look(page, 'chat in large text')
    })
  })
}

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    for (const part of ['settings', 'the rest'] as const) {
      test(`every visible button and link does something: ${part}`, async ({ page, site, context, browser, trouble }) => {
        test.setTimeout(300_000)
        await context.grantPermissions(['clipboard-read', 'clipboard-write'])
        await context.route(/^https:/, r => r.fulfill({ contentType: 'text/html', body: '<title>outside</title>' }))
        const id = await ready(page, site)
        await page.goto(`/projects/${id}`)
        await say(page, 'Compare the tools, then write a brief')
        await untilState(page, SECOND, 'needs_you')
        const empty = await makeProject(page, 'Empty', 'Nothing yet')
        const agent = `/company/${(await api<AgentsAnswer>(page, '/api/agents')).agents.find(a => a.name === 'Researcher')!.id}`
        const other = await browser.newPage({ baseURL: site.origin })
        await signIn(other, site)
        // What changes something is looked at elsewhere. Here it is refused, so that every screen stays as it is.
        await page.route('**/api/**', r => r.request().method() === 'POST' ? r.abort() : r.continue())
        const press = (name: string) => () => page.getByRole('button', { name, exact: true }).click()
        const all: Record<typeof part, Screen[]> = {
          settings: [
            ...SETTINGS.map((s): Screen => [s, `/settings/${s}`, 'main h2']),
            ...size === 'phone' ? [['list', '/settings', '[data-sections]'] as Screen] : [],
            ['a limit that was typed', '/settings/limits', '[data-limit=dayMicros]', () => page.locator('[data-limit=dayMicros] input').fill('3')],
            ['a new key', '/settings/secrets', '[data-secret=tavily]', async () => { await press('Replace the key of Tavily')(); await page.locator('#key-value').fill('something') }],
            ['remove a key', '/settings/secrets', '[data-secret=tavily]', press('Remove the key of Tavily')],
            ['a new provider', '/settings/models', '[data-provider]', async () => { await press('Add a provider')(); await page.getByLabel('Service', { exact: true }).selectOption('OpenAI') }],
            ['change a provider', '/settings/models', '[data-provider]', press('Change z.ai')],
            ['remove a provider', '/settings/models', '[data-provider]', press('Remove z.ai')],
            ['sign out all others', '/settings/profile', '[data-device]', press('Sign out all others')],
            ['no such part', '/settings/none', '[data-not-found]'],
          ],
          'the rest': [
            ['plugin', '/plugins/web-search', '[data-access]'], ['plugin with Tavily picked', '/plugins/web-search', '[data-access]', () => page.getByRole('button', { name: 'Tavily', exact: true }).click()], ['no such plugin', '/plugins/none', '[data-not-found]'],
            ['new project', '/projects/new', '[data-new-project] li'], ['new project with a goal', '/projects/new', '[data-new-project] li', () => page.getByLabel('Goal').fill('A goal')],
            ['company', '/company', '[data-company]'], ['an agent', agent, '[data-profile]'], ['an old version', agent, '[data-profile]', press('Show version 1')],
            ['menu of an agent', agent, '[data-profile]', () => page.locator('[data-more]').click()],
            ['an agent being changed', agent, '[data-profile]', async () => { await press('Edit')(); await page.getByRole('combobox', { name: 'Time for one task' }).selectOption('own') }],
            ['hire', '/company/hire', '[data-hire]'], ['no such agent', '/company/none', '[data-not-found]'],
            ['empty project', `/projects/${empty}`, '[data-goal]'], ['chat', `/projects/${id}`, '[data-finished-line]'],
            ['account menu', '/needs', '[data-need]', () => page.locator('[data-account]').click()],
          ],
        }
        const { dead, pressed } = await pressAll(page, all[part], true)
        expect(dead).toEqual([])
        expect(pressed).toBeGreaterThan(20)
        expect(trouble.elsewhere.splice(0).filter(u => !/^https:\/\/(z\.ai|app\.tavily\.com|platform\.openai\.com)\//.test(u))).toEqual([])
        await other.close()
      })
    }

    test('no key: every visible button and link does something', async ({ page, site, context, trouble }) => {
      test.setTimeout(150_000)
      await context.route(/^https:/, r => r.fulfill({ contentType: 'text/html', body: '<title>outside</title>' }))
      await signIn(page, site)
      await useTavily(page)
      await page.locator('[data-add-key]').waitFor()
      const { dead } = await pressAll(page, [
        ['first step', '/', '[data-add-key]'], ['no projects', '/projects', '[data-no-projects]'], ['secrets', '/settings/secrets', '[data-secret]'], ['models', '/settings/models', '[data-form=new]'], ['plugin', '/plugins/web-search', '[data-no-key]'],
      ], true)
      expect(dead).toEqual([])
      expect(trouble.elsewhere).toEqual([])
    })

    test('the new pages work with the keyboard alone, and focus can be seen', async ({ page, site }) => {
      await signIn(page, site)
      const missing: string[] = []
      /** Presses Tab until this is reached, and looks at each stop on the way. */
      const tabTo = async (name: string) => {
        for (let i = 0; i < 40; i++) {
          await page.keyboard.press('Tab')
          await page.waitForFunction(() => document.getAnimations().every(a => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'))
          const at = await page.evaluate(() => { const e = document.activeElement as HTMLElement; const label = e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent; const s = [e, ...e.querySelectorAll('span')].map(x => getComputedStyle(x)); return { name: (e.getAttribute('aria-label') || label || e.innerText || e.tagName).trim(), ring: s.some(x => x.boxShadow.replace(/rgba\(0, 0, 0, 0\)[^,]*(, )?/g, '').trim() !== '' && x.boxShadow !== 'none') } })
          if (!at.ring && at.name !== 'BODY') missing.push(at.name)
          if (at.name === name) return
        }
        throw new Error(`Tab never came to ${name}`)
      }
      await page.goto('/settings/models')
      await page.locator('[data-form=new]').waitFor()
      await tabTo('Anthropic format')
      await page.keyboard.press('Enter')
      await tabTo('Service')
      // The first letters pick from the list.
      await page.keyboard.type('Anth')
      await expect(page.getByLabel('Address')).toHaveValue('https://api.anthropic.com')
      await tabTo('Key')
      await page.keyboard.type('planted-claude-keyboard')
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-model] [data-test-says]')).toContainText('answered a real call')
      await tabTo('Model of Researcher')
      await page.goto('/plugins/web-search')
      await page.locator('[data-access]').first().waitFor()
      await tabTo('Address of SearXNG')
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('http://localhost:1/')
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-service-test=unreachable]')).toBeVisible()
      await expect(page.getByLabel('Address of SearXNG')).toHaveValue('http://localhost:1')
      await tabTo('Save and test')
      await tabTo('Let the Product Manager use Web search')
      await page.keyboard.press('Space')
      await expect(page.getByRole('switch', { name: 'Let the Product Manager use Web search' })).toHaveAttribute('aria-checked', 'true')
      await page.goto('/settings/limits')
      await page.locator('[data-limit]').first().waitFor()
      await tabTo('Money for one day, in dollars')
      await page.keyboard.press('ControlOrMeta+a')
      await page.keyboard.type('2.50')
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-name=Today]').first()).toContainText('of $2.50')
      await tabTo('Time zone')
      expect(missing).toEqual([])
    })
  })
}
