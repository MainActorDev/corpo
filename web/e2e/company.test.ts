// The program the owner starts, from the first sign-in to the brief, against stand-ins for z.ai and Tavily.
import type { ProjectAnswer } from '../../server/src/api-types.ts'
import { KEYS, makeProject, ready, saveKeys, say, send, useTavily } from './support/company.ts'
import { FIRST, QUESTION, SECOND, call, door, plays, roleOf, story } from './support/outside.ts'
import { LAPTOP, PHONE, api, entry, expect, signIn, test, theProject, threadOf, untilState } from './support/test.ts'

test.use({ program: 'real', strict: true })

for (const [name, viewport, service] of [['laptop', LAPTOP, 'searxng'], ['phone', PHONE, 'searxng'], ['laptop', LAPTOP, 'tavily']] as const) {
  test(`from the first sign-in to the brief on a ${name}, with ${service}`, async ({ page, site, outside }) => {
    const phone = name === 'phone'
    await page.setViewportSize(viewport)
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

    // One card leads to the keys.
    const card = page.locator('[data-add-key]')
    await expect(card).toHaveCount(1)
    await expect(card).toContainText('Add your AI key')
    await card.getByRole('link', { name: 'Open Secrets' }).click()
    await expect(page).toHaveURL(/\/settings\/secrets$/)
    await expect(page.locator('[data-secret=zai]')).toContainText('No agent can work without it')
    await page.getByLabel('Key of z.ai').fill(KEYS.zai)
    await page.getByRole('button', { name: 'Save and test' }).click()
    await expect(page.locator('[data-secret=zai] [data-test-says]')).toContainText('z.ai accepted the key. This does not show whether the account has credit.')
    if (service === 'tavily') {
      await useTavily(page)
      await expect(page.locator('[data-secret=tavily] [data-test-says]')).toHaveText('Not saved. Agents work without web search.')
      await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
      await page.getByLabel('Key of Tavily').fill(KEYS.tavily)
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-secret=tavily] [data-test-says]')).toContainText('Tavily accepted the key.')
    } else {
      // SearXNG runs at its usual address, so the owner has nothing more to do.
      await expect(page.locator('[data-secret=tavily] [data-test-says]')).toHaveText('Not needed. Web search uses your SearXNG, and this key is only for Tavily.')
    }

    // The start page goes on by itself now.
    await page.goto('/')
    await expect(page).toHaveURL(/\/projects$/)
    await expect(card).toHaveCount(0)
    await page.locator('[data-no-projects]').getByRole('link', { name: 'New project' }).click()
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
    await expect(entry(page, SECOND)).toContainText(phone ? 'Waiting its turn' : `Waits for ${FIRST}`)
    researches.open()

    // The line of the finished thread has its file, and the file says where it comes from.
    const line = page.locator('[data-finished-line]').filter({ hasText: FIRST })
    await expect(line).toContainText('From the web')
    await line.locator('[data-finished-file="docs/comparison.md"]').click()
    const file = page.locator('[data-open-file]')
    await expect(file).toContainText('Take the static site')
    await expect(file.locator('[data-web]')).toContainText('An agent wrote this after reading pages from the web. Check what matters.')
    await page.goto('/needs')
    await expect(page.locator('[data-need]')).toContainText(QUESTION)
    await page.getByRole('button', { name: 'Developers' }).click()
    await expect(page.locator('[data-nothing]')).toBeVisible()
    await untilState(page, SECOND, 'done')
    await page.goto((await threadOf(page, SECOND)).project)
    // Made from a file that came from the web, so the brief has the mark too.
    await expect(entry(page, SECOND).locator('[data-file="docs/brief.md"] [data-web]')).toBeVisible()
    await entry(page, SECOND).locator('[data-file="docs/brief.md"]').click()
    await expect(file.locator('[data-markdown]')).toContainText('Who it is for: Developers')
    expect([outside!.searxng.requests.length, outside!.tavily.requests.length]).toEqual(service === 'searxng' ? [1, 0] : [0, 1])
  })
}

for (const place of ['the chat', 'Needs you'] as const) {
  test(`a question of the coordinator is answered in ${place}, and new messages wait until then`, async ({ page, site, outside }) => {
    const heard: string[] = []
    outside!.answer = r => {
      if (roleOf(r) !== 'coordinator') return story(r)
      heard.push(r.messages.map(m => m.content).join('\n'))
      return plays({ coordinator: heard.length === 1 ? [call('ask_owner', { question: 'For which country?', choices: ['Indonesia', 'Germany'] })] : [call('answer', { message: 'x' }), call('answer', { message: `Noted, answer ${heard.length}.` })] })(r)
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

test('without a key the project page has the card, and the question leads to Secrets', async ({ page, site }) => {
  await signIn(page, site)
  const id = await makeProject(page)
  await page.goto(`/projects/${id}`)
  await expect(page.locator('[data-add-key]')).toBeVisible()
  await say(page, 'Compare the tools')
  const card = page.locator('[data-coordinator] [data-need]')
  await expect(card).toContainText('No model is set up on this server yet')
  await expect(card.getByRole('button')).toHaveText(['Try again', 'Stop'])
  await expect(card.locator('[data-to-secrets]')).toHaveText('Open Secrets')
  await page.goto('/needs')
  await page.locator('[data-need] [data-to-secrets]').click()
  await expect(page).toHaveURL(/\/settings\/secrets$/)
  // The key comes from elsewhere, and the card goes away without a reload.
  await page.goto(`/projects/${id}`)
  await expect(page.locator('[data-add-key]')).toBeVisible()
  await saveKeys(page)
  await expect(page.locator('[data-add-key]')).toHaveCount(0)
  await card.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('[data-post-by=agent]').first()).toContainText('The Researcher compares the tools.')
})

for (const [reason, refusal] of [['key', { status: 401 }], ['credit', { status: 402 }], ['busy', { status: 400, code: '1301' }]] as const) {
  test(`a refused call (${reason}): ${reason === 'busy' ? 'no link, because a key does not help' : 'the thread has a link to Secrets'}`, async ({ page, site, outside }) => {
    outside!.answer = r => roleOf(r) === 'researcher' ? refusal : story(r)
    const id = await ready(page, site)
    await page.goto(`/projects/${id}`)
    await say(page, 'Compare the tools')
    await untilState(page, FIRST, 'needs_you')
    await page.goto((await threadOf(page, FIRST)).path)
    await expect(page.locator('[data-panel] [data-need]')).toBeVisible()
    await expect(page.locator('[data-panel] [data-to-secrets]')).toHaveCount(reason === 'busy' ? 0 : 1)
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
