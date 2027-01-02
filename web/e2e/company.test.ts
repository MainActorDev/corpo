// The program the owner starts, from the first sign-in to the brief, against stand-ins for the AI providers and Tavily.
import type { ProjectAnswer } from '../../server/src/api-types.ts'
import type { Outside } from './support/outside.ts'
import { KEYS, makeProject, ready, saveKeys, say, send, useTavily } from './support/company.ts'
import { FIRST, QUESTION, SECOND, call, door, plays, roleOf, story } from './support/outside.ts'
import type { Page } from '@playwright/test'
import { LAPTOP, PHONE, api, entry, expect, signIn, test, theProject, threadOf, untilState } from './support/test.ts'

test.use({ program: 'real', strict: true })

/** What the owner picks in the form. Everything that is not typed here comes from the ready-made choice. */
const BRAINS = {
  anthropic: { format: 'Anthropic format', service: 'Anthropic', model: 'Claude Sonnet 5', id: 'claude-sonnet-5', at: (o: Outside) => o.anthropic, type: async () => {} },
  openai: {
    format: 'OpenAI format', service: 'OpenAI', model: 'Test Model', id: 'gpt-test', at: (o: Outside) => o.openai,
    type: async (page: Page) => {
      for (const [label, text] of [['Model ID', 'gpt-test'], ['Shown name', 'Test Model'], ['Can read at once, in tokens', '400,000'], ['Longest answer, in tokens', '128,000']] as const) await page.getByLabel(label).fill(text)
      await page.getByRole('button', { name: 'Known price' }).click()
      for (const [label, text] of [['Text in', '2.00'], ['Text in, from the cache', '0.10'], ['Text out', '10.00']] as const) await page.getByLabel(label, { exact: true }).fill(text)
    },
  },
  zai: { format: 'OpenAI format', service: 'z.ai', model: 'GLM-5.4', id: 'glm-5.4', at: (o: Outside) => o.zai, type: async () => {} },
} as const
const WAYS = [
  ['laptop', LAPTOP, 'searxng', 'anthropic', 'dark'], ['phone', PHONE, 'searxng', 'anthropic', 'light'], ['laptop', LAPTOP, 'searxng', 'openai', 'light'],
  ['phone', PHONE, 'searxng', 'openai', 'dark'], ['laptop', LAPTOP, 'tavily', 'zai', 'dark'],
] as const

for (const [name, viewport, service, brain, theme] of WAYS) {
  test(`from the first sign-in to the brief on a ${name} (${theme}), with ${brain} and ${service}`, async ({ page, site, outside }) => {
    const phone = name === 'phone'
    await page.setViewportSize(viewport)
    await page.addInitScript(t => localStorage.setItem('corpo.theme', t), theme)
    // The coordinator and the Researcher wait at a door, so that each state can be seen.
    const [reads, researches] = [door(), door()]
    outside!.answer = async r => {
      const role = roleOf(r)
      if (role === 'coordinator') await reads.wait()
      if (role === 'researcher') await researches.wait()
      return story(r)
    }

    // Password and code, nothing else.
    await page.goto('/')
    await expect(page.locator('form input:visible')).toHaveCount(1)
    await page.getByLabel('Password', { exact: true }).fill(site.account!.password)
    await page.keyboard.press('Enter')
    await page.getByLabel('Digit 1').click()
    await page.keyboard.type(site.code())

    // One card leads to the providers.
    const card = page.locator('[data-step="1"]')
    await expect(card).toHaveCount(1)
    await expect(card).toContainText('Add an AI provider')
    await card.getByRole('link', { name: 'Open AI models' }).click()
    await expect(page).toHaveURL(/\/settings\/models$/)
    expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(theme === 'dark')
    const { format, service: preset, model, id: modelId, at, type } = BRAINS[brain]
    await page.getByRole('button', { name: format }).click()
    await page.getByLabel('Service', { exact: true }).selectOption(preset)
    await page.getByLabel('Key', { exact: true }).fill(KEYS.zai)
    await type(page)
    await page.getByRole('button', { name: 'Save and test' }).click()
    const line = page.locator(`[data-model="${modelId}"]`)
    await expect(line.locator('[data-test-says]')).toContainText(`${preset} answered a real call, and ${model} used a tool.`)
    expect(at(outside!).pings).toHaveLength(1)
    await expect(page.locator('[data-form]')).toHaveCount(0)
    if (service === 'tavily') {
      await useTavily(page)
      await page.goto('/settings/secrets')
      await expect(page.locator('[data-secret=tavily] [data-test-says]')).toHaveText('Not saved. Agents work without web search.')
      await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
      await page.getByLabel('Key of Tavily').fill(KEYS.tavily)
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-secret=tavily] [data-test-says]')).toContainText('Tavily accepted the key.')
    } else {
      // SearXNG runs at its usual address, so the owner has nothing more to do.
      await page.goto('/settings/secrets')
      await expect(page.locator('[data-secret=tavily] [data-test-says]')).toHaveText('Not needed. Web search uses your SearXNG, and this key is only for Tavily.')
    }

    // Home leads to the first project now.
    await page.goto('/')
    await expect(page.locator('[data-step="2"]')).toHaveAttribute('aria-current', 'step')
    await expect(card.getByRole('link')).toHaveCount(0)
    await page.locator('[data-step="2"]').getByRole('link', { name: 'New project' }).click()
    await page.getByLabel('Goal').fill('A landing page that says what Corpo does.')
    await page.getByLabel('Short name').fill('Landing page')
    await expect(page.locator('[data-name=Agents] li')).toHaveText([/Researcher.*Finds facts/, /Product Manager.*short brief/])
    await page.getByRole('button', { name: 'Create project' }).click()
    await expect(page).toHaveURL(/\/projects\/[\w-]+$/)
    const box = page.getByLabel('Message the project')
    await expect(box).toBeFocused()
    await expect(page.locator('[data-goal]')).toHaveText('A landing page that says what Corpo does.')
    expect((await theProject(page)).project).toMatchObject({ name: 'Landing page', goal: 'A landing page that says what Corpo does.' })

    await page.keyboard.type('Compare the tools, then write a brief')
    await page.keyboard.press('Enter')
    await expect(page.locator('[data-reading]')).toContainText('Coordinator is reading')
    reads.open()
    await expect(page.locator('[data-post-by=agent]')).toContainText('The Researcher compares the tools.')
    await expect(page.locator('[data-coordinator]')).toHaveCount(0)
    await expect(page.locator('[data-post-by], [data-entry]').nth(1)).toHaveAttribute('data-post-by', 'agent')
    await expect(entry(page, FIRST)).toHaveAttribute('data-state', 'working')
    // The next step is not decided yet, so nothing of it is there.
    await expect(entry(page, SECOND)).toHaveCount(0)
    researches.open()

    // The coordinator reads the result and says why the next one works.
    await expect(page.locator('[data-post-by=agent]').filter({ hasText: 'The comparison is there' })).toContainText(new RegExp(`Product Manager.*${SECOND}`))

    // The line of the finished thread has its file, and the file says where it comes from.
    const finished = page.locator('[data-finished-line]').filter({ hasText: FIRST })
    await expect(finished).toContainText('From outside')
    await finished.locator('[data-finished-file="docs/comparison.md"]').click()
    const file = page.locator('[data-open-file]')
    await expect(file).toContainText('Take the static site')
    await expect(file.locator('[data-web]')).toContainText('An agent wrote this after reading text from outside, such as a web page or the answer of a plugin. Check what matters.')
    await page.goto('/needs')
    await expect(page.locator('[data-need]')).toContainText(QUESTION)
    await page.getByRole('button', { name: 'Developers' }).click()
    await expect(page.locator('[data-nothing]')).toBeVisible()
    await untilState(page, SECOND, 'done')
    await page.goto((await threadOf(page, SECOND)).project)
    await expect(page.locator('[data-post-by=agent]').last()).toContainText('The brief is ready in docs/brief.md.')
    // Made from a file that came from the web, so the brief has the mark too.
    await expect(entry(page, SECOND).locator('[data-file="docs/brief.md"] [data-web]')).toBeVisible()
    await entry(page, SECOND).locator('[data-file="docs/brief.md"]').click()
    await expect(file.locator('[data-markdown]')).toContainText('Who it is for: Developers')
    expect([outside!.searxng.requests.length, outside!.tavily.requests.length]).toEqual(service === 'searxng' ? [1, 0] : [0, 1])
    // Every agent thought with the chosen one, and nobody asked another.
    const roles = (b: keyof typeof BRAINS) => [...new Set(BRAINS[b].at(outside!).requests.map(roleOf))].sort()
    for (const b of ['anthropic', 'openai', 'zai'] as const) expect(roles(b), b).toEqual(b === brain ? ['coordinator', 'manager', 'researcher'] : [])
    expect(outside!.anthropic.wrong).toEqual([])
    await page.goto('/settings/models')
    await expect(page.locator('[data-fact="Spent today"]')).toHaveText(/^\$0\.\d*[1-9]\d*$/)
  })
}

for (const place of ['the chat', 'Needs you'] as const) {
  test(`a question of the coordinator is answered in ${place}, and new messages wait until then`, async ({ page, site, outside }) => {
    const heard: string[] = []
    outside!.answer = r => {
      if (roleOf(r) !== 'coordinator') return story(r)
      heard.push(r.messages.map(m => m.content).join('\n'))
      return plays({ coordinator: heard.length === 1 ? [call('ask_owner', { question: 'For which country?', choices: ['Indonesia', 'Germany'] })] : [call('finish', { message: 'x' }), call('finish', { message: `Noted, answer ${heard.length}.` })] })(r)
    }
    const id = await ready(page, site)
    await page.goto(`/projects/${id}`)
    await say(page, 'Write about the prices')
    const card = page.locator('[data-coordinator] [data-need]')
    await expect(card).toContainText('For which country?')
    await expect(page.locator('[data-reader]')).toHaveText('The coordinator waits for your answer above. New messages wait until then too.')
    await say(page, 'And keep it short')
    await expect(page.locator('[data-post-by=owner]')).toHaveCount(2)
    expect(heard).toHaveLength(1)
    if (place === 'Needs you') {
      await page.goto('/needs')
      const need = page.locator('[data-need]')
      await expect(need).toContainText('Coordinator')
      // Its thread is the chat itself.
      await expect(need.getByRole('link', { name: 'Project chat' })).toHaveAttribute('href', `/projects/${id}`)
      await need.getByRole('button', { name: 'Indonesia' }).click()
      await expect(page.locator('[data-nothing]')).toBeVisible()
      await page.goto(`/projects/${id}`)
    } else await card.getByRole('button', { name: 'Indonesia' }).click()
    // First the answer, then the message that waited.
    await expect(page.locator('[data-post-by=agent]')).toHaveCount(2)
    await expect(page.locator('[data-coordinator]')).toHaveCount(0)
    expect(heard[1]).toContain('Indonesia')
    expect(heard[1]).not.toContain('And keep it short')
    expect(heard.at(-1)).toContain('And keep it short')
    await expect(page.locator('[data-reader]')).toContainText('The coordinator reads your message')
  })
}

test('without a provider the project page has the card, and the question leads to AI models', async ({ page, site }) => {
  await signIn(page, site)
  const id = await makeProject(page)
  await page.goto(`/projects/${id}`)
  await expect(page.locator('[data-add-key]')).toBeVisible()
  await say(page, 'Compare the tools')
  const card = page.locator('[data-coordinator] [data-need]')
  await expect(card).toContainText('No AI model is set up on this server yet')
  await expect(card.getByRole('button')).toHaveText(['Try again', 'Stop'])
  await expect(card.locator('[data-to-models]')).toHaveText('Open AI models')
  await page.goto('/needs')
  await page.locator('[data-need] [data-to-models]').click()
  await expect(page).toHaveURL(/\/settings\/models$/)
  // The key comes from elsewhere, and the card goes away without a reload.
  await page.goto(`/projects/${id}`)
  await expect(page.locator('[data-add-key]')).toBeVisible()
  await saveKeys(page)
  await expect(page.locator('[data-add-key]')).toHaveCount(0)
  await card.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('[data-post-by=agent]').first()).toContainText('The Researcher compares the tools.')
})

for (const [reason, refusal] of [['key', { status: 401 }], ['credit', { status: 402 }], ['busy', { status: 400, code: '1301' }]] as const) {
  test(`a refused call (${reason}): ${reason === 'busy' ? 'no link, because a key does not help' : 'the thread has a link to AI models'}`, async ({ page, site, outside }) => {
    outside!.answer = r => roleOf(r) === 'researcher' ? refusal : story(r)
    const id = await ready(page, site)
    await page.goto(`/projects/${id}`)
    await say(page, 'Compare the tools')
    await untilState(page, FIRST, 'needs_you')
    await page.goto((await threadOf(page, FIRST)).path)
    await expect(page.locator('[data-panel] [data-need]')).toBeVisible()
    await expect(page.locator('[data-panel] [data-to-models]')).toHaveCount(reason === 'busy' ? 0 : 1)
  })
}

test('access that is switched off while the Researcher works counts from its next step', async ({ page, site, outside, context }) => {
  const first = door()
  let calls = 0
  outside!.answer = async r => {
    if (roleOf(r) !== 'researcher') return story(r)
    if (calls++ === 0) return story(r)
    await first.wait()
    return story(r)
  }
  const id = await ready(page, site)
  await page.goto('/plugins/web-search')
  const other = await context.newPage()
  await other.goto('/plugins/web-search')
  await send(page, `/api/projects/${id}/posts`, { text: 'Compare the tools' })
  await first.arrived
  const names = () => outside!.zai.requests.filter(r => roleOf(r) === 'researcher').map(r => r.tools!.map(t => t.function.name).includes('web_search'))
  expect(names()).toEqual([true, true])
  const toggle = page.getByRole('switch', { name: 'Let the Researcher use Web search' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('[data-none]')).toHaveText('No agent can use it now.')
  // The other tab hears it too.
  await expect(other.getByRole('switch', { name: 'Let the Researcher use Web search' })).toHaveAttribute('aria-checked', 'false')
  first.open()
  await untilState(page, FIRST, 'done')
  expect(names()).toEqual([true, true, false])
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
})

test.describe(() => {
  test.use({ program: 'odd' })
  test('a message that no coordinator will read says so', async ({ page, site }) => {
    await signIn(page, site)
    await page.goto((await threadOf(page, 'Write strange files')).project)
    await say(page, 'Is anybody there?')
    await expect(page.locator('[data-unread]')).toHaveText('Nobody reads this message. It is only saved.')
    await expect(page.locator('[data-reader]')).toHaveText('No coordinator read your last message.')
    await page.reload()
    await expect(page.locator('[data-unread]')).toBeVisible()
    expect((await api<ProjectAnswer>(page, `/api/projects/${(await theProject(page)).project.id}`)).coordinator).toBeNull()
  })
})
