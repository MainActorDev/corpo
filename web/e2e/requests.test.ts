// What the coordinator decides, in the project chat: why, who works next, and how the owner stops all of it.
import type { RequestsAnswer } from '../../server/src/api-types.ts'
import { ready, say } from './support/company.ts'
import { call, door, roleOf, stepsBefore, type Answer } from './support/outside.ts'
import { look } from './support/look.ts'
import { pressAll } from './support/walk.ts'
import { api, entry, expect, onNextPost, test, untilState } from './support/test.ts'

test.use({ program: 'real', strict: false })

const ONE = 'Look at the old page'
const TWO = 'List the open points'
const task = (agent: string, title: string, file: string) => ({ agent, title, instructions: `Write ${file}.`, files: [] })
/** Two agents at once. Both wait at a door. */
function both(work: ReturnType<typeof door>): Answer {
  return async r => {
    const role = roleOf(r)
    if (role === 'coordinator') return stepsBefore(r) === 0 ? call('start_step', { reason: 'These two do not need each other.', tasks: [task('Researcher', ONE, 'docs/old.md'), task('Product Manager', TWO, 'docs/open.md')] }) : call('finish', { message: 'Both are ready.' })
    await work.wait()
    if (r.messages.some(m => m.role === 'assistant')) return { ...call('hand_in'), text: 'Ready.' }
    return call('write_file', { path: role === 'researcher' ? 'docs/old.md' : 'docs/open.md', content: '# Text\n' })
  }
}

test('two agents of one step are shown as working together, and the request goes away when it is finished', async ({ page, site, outside }) => {
  const work = door()
  outside!.answer = both(work)
  const id = await ready(page, site)
  await page.goto(`/projects/${id}`)
  await say(page, 'See what we have')
  const step = page.locator('[data-decided-step="1"]')
  await expect(step).toContainText('These two do not need each other.')
  await expect(step.locator('[data-together]')).toHaveText('2 agents work at the same time')
  await expect(step.locator('[data-next-thread]')).toHaveText([/Researcher.*Look at the old page.*Working/, /Product Manager.*List the open points.*Working/])
  // The reason stands before the two threads.
  await expect(page.locator('[data-decided-step], [data-entry]').first()).toHaveAttribute('data-decided-step', '1')
  const bar = page.locator('[data-request]')
  await expect(bar).toHaveAttribute('data-request', 'open')
  await expect(bar.locator('[data-request-words]')).toHaveText('See what we have')
  await step.locator('[data-next-thread]').nth(1).click()
  await expect(page.locator('[data-panel] h2')).toHaveText(TWO)
  await page.goBack()
  work.open()
  await untilState(page, TWO, 'done')
  await expect(page.locator('[data-post-by=agent]').last()).toContainText('Both are ready.')
  await expect(step.locator('[data-together]')).toHaveText('2 agents worked at the same time')
  await expect(bar).toHaveCount(0)
})

test('an open request at every size and in both themes, and each of its buttons does something', async ({ page, site, outside }) => {
  test.setTimeout(240_000)
  const work = door()
  outside!.answer = both(work)
  const id = await ready(page, site)
  await page.goto(`/projects/${id}`)
  await say(page, 'See what we have, and say it in one long line that has no room next to a button on a small phone')
  await untilState(page, TWO, 'working')
  const open = async () => { await page.locator('[data-stop-request]').click(); await expect(page.getByRole('dialog')).toBeVisible() }
  for (const [width, height] of [[1440, 900], [1024, 768], [390, 844], [320, 568]] as const) {
    await page.setViewportSize({ width, height })
    await look(page, `request at ${width}`)
    await open()
    await look(page, `stop the request at ${width}`)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
  await page.route('**/stop', r => r.abort())
  const { dead } = await pressAll(page, [['stop the request', `/projects/${id}`, '[data-request]', open]])
  expect(dead).toEqual([])
  work.open()
})

test('stopping a request names what stops, survives a lost connection, and stops all of it', async ({ page, site, outside }) => {
  const work = door()
  outside!.answer = both(work)
  const id = await ready(page, site)
  await page.goto(`/projects/${id}`)
  await say(page, 'See what we have')
  await untilState(page, TWO, 'working')
  await page.getByRole('button', { name: 'Stop this request' }).click()
  const sure = page.getByRole('dialog')
  await expect(sure).toContainText('Stop this request?')
  await expect(sure.locator('[data-what-stops] li')).toHaveText([/Look at the old page, Researcher/, /List the open points, Product Manager/])
  await sure.getByRole('button', { name: 'Let it go on' }).click()
  await expect(sure).toHaveCount(0)
  await expect(entry(page, ONE)).toHaveAttribute('data-state', 'working')
  await page.getByRole('button', { name: 'Stop this request' }).click()
  await onNextPost(page, '**/stop', r => r.abort())
  await sure.locator('[data-yes-stop]').click()
  await expect(sure.getByRole('alert')).toContainText('The request may still go on. The server cannot be reached.')
  await sure.getByRole('button', { name: 'Try again' }).click()
  await expect(sure).toHaveCount(0)
  for (const t of [ONE, TWO]) await expect(entry(page, t)).toHaveAttribute('data-state', 'stopped')
  await expect(page.locator('[data-request]')).toHaveCount(0)
  await expect(page.locator('[data-post-by=agent]').last()).toContainText('You stopped this request')
  expect((await api<RequestsAnswer>(page, `/api/projects/${id}/requests`)).requests.map(r => r.state)).toEqual(['stopped'])
  work.open()
})

for (const [label, state] of [['Go on', 'finished'], ['Finish here', 'finished'], ['Stop', 'stopped']] as const) {
  test(`after eight decisions the owner is asked, and he answers "${label}"`, async ({ page, site, outside }) => {
    test.setTimeout(150_000)
    let ends = false
    outside!.answer = r => {
      const n = stepsBefore(r)
      if (roleOf(r) === 'coordinator') return ends ? call('finish', { message: 'Now it is enough.' }) : call('start_step', { reason: `Part ${n + 1} comes next.`, tasks: [task('Product Manager', `Part ${n + 1}`, `docs/part-${n + 1}.md`)] })
      const file = /docs\/part-\d+\.md/.exec(r.messages[1]!.content!)![0]
      return r.messages.some(m => m.role === 'assistant') ? { ...call('hand_in'), text: 'Ready.' } : call('write_file', { path: file, content: '# Part\n' })
    }
    const id = await ready(page, site)
    await page.goto(`/projects/${id}`)
    await say(page, 'Write all parts')
    const card = page.locator('[data-coordinator] [data-need]')
    await expect(card).toBeVisible({ timeout: 60_000 })
    await expect(page.locator('[data-decided-step]')).toHaveCount(8)
    await expect(card.getByRole('group', { name: 'Choices' }).getByRole('button')).toHaveText(['Go on', 'Finish here', 'Stop'])
    const bar = page.locator('[data-request]')
    await expect(bar).toHaveAttribute('data-request', 'waiting')
    await expect(bar.locator('[data-status]')).toHaveText('Waits for you')
    ends = true
    await card.getByRole('button', { name: label, exact: true }).click()
    await expect(card).toHaveCount(0)
    await expect(bar).toHaveCount(0)
    expect((await api<RequestsAnswer>(page, `/api/projects/${id}/requests`)).requests[0]!.state).toBe(state)
    if (label === 'Go on') await expect(page.locator('[data-post-by=agent]').last()).toContainText('Now it is enough.')
  })
}
