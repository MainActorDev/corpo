// The search service on the page of Web search: choose it, save it, test it, and what the other pages say then.
import type { PluginsAnswer } from '../../server/src/api-types.ts'
import type { SearxReply } from '../../server/test/support/fakes.ts'
import { KEYS, ready, saveKeys, send } from './support/company.ts'
import { FIRST } from './support/outside.ts'
import { LAPTOP, PHONE, api, expect, onNextPost, signIn, test, untilState } from './support/test.ts'

test.use({ program: 'real' })
const status = (code: number): SearxReply => (_req, res) => { res.writeHead(code).end('planted') }

for (const [name, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`SearXNG is saved and tested, and each result is said in plain words, on a ${name}`, async ({ page, site, outside }) => {
    await page.setViewportSize(viewport)
    await signIn(page, site)
    await page.goto('/plugins/web-search')
    const part = page.locator('[data-name="Search service"]')
    const says = part.locator('[data-service-test]')
    const button = part.getByRole('button', { name: 'Save and test' })
    const address = page.getByLabel('Address of SearXNG')
    await expect(address).toHaveValue('http://127.0.0.1:18888')
    await expect(says).toHaveText('Not tested yet.')
    await expect(page.locator('[data-no-key]')).toHaveCount(0)
    for (const [reply, result, words] of [
      [[{ url: 'https://a.example/' }, { url: 'https://b.example/' }], 'works', 'SearXNG works. The test search found 2 pages.'], [[{ url: 'https://a.example/' }], 'works', 'found 1 page.'],
      [status(403), 'json_off', 'Add json to search.formats'], [{ blocked: [['google cse', 'planted']] }, 'blocked', 'its search engine gives nothing'], [status(429), 'busy', 'too many requests'],
      [status(500), 'failing', 'an error of its own'], [status(404), 'not_searxng', 'it is not a SearXNG'], [(req => { req.socket.destroy() }) as SearxReply, 'unreachable', 'Nobody answers at this address'],
    ] as [SearxReply, string, string][]) {
      outside!.searxng.state.find = () => reply
      await button.click()
      await expect(says).toContainText(words)
      await expect(says).toHaveAttribute('data-service-test', result)
      await expect(says).not.toContainText('planted')
    }
    // A wrong address is not saved, and what was typed stays.
    await address.fill('http://search.example')
    await expect(part.locator('[data-not-saved]')).toBeVisible()
    await button.click()
    await expect(part.getByRole('alert')).toHaveText('Plain http is only for this machine, a private address or a name without a dot. Use https:// for any other.')
    await expect(address).toHaveValue('http://search.example')
    expect((await api<PluginsAnswer>(page, '/api/plugins')).plugins[0]!.service!.address).toBe('http://127.0.0.1:18888')
    // A lost request can be sent again.
    outside!.searxng.state.find = () => [{ url: 'https://a.example/' }]
    await address.fill('http://127.0.0.1:18888/')
    await onNextPost(page, '**/api/plugins/web-search/service', r => r.abort())
    await button.click()
    await expect(part.getByRole('alert')).toContainText('Not saved. The server cannot be reached.')
    await onNextPost(page, '**/service/test', r => r.abort())
    await part.getByRole('button', { name: 'Try again' }).click()
    await expect(part.getByRole('alert')).toContainText('It is saved, but the test did not run.')
    await part.getByRole('button', { name: 'Try again' }).click()
    await expect(says).toHaveAttribute('data-service-test', 'works')
    await expect(address).toHaveValue('http://127.0.0.1:18888')
    await expect(part.locator('[data-not-saved]')).toHaveCount(0)
    expect(outside!.tavily.requests).toEqual([])
  })
}

test('Tavily is chosen and left again, and every page tells what is true for the choice', async ({ page, site, outside, context }) => {
  await signIn(page, site)
  await send(page, '/api/keys/zai', { key: KEYS.zai })
  const other = await context.newPage()
  await other.goto('/plugins/web-search')
  await page.goto('/plugins/web-search')
  const part = page.locator('[data-name="Search service"]')
  const about = page.locator('[data-name=About]')
  await expect(about).toContainText('your own SearXNG')
  await expect(about).not.toContainText('Credits')
  await expect(page.locator('[data-name=Access]')).not.toContainText('tavily')

  await part.getByRole('button', { name: 'Tavily', exact: true }).click()
  // Nothing is chosen before it is saved, also after a reload.
  await page.reload()
  await expect(part.locator('[data-not-saved]')).toBeVisible()
  await expect(part).toHaveAttribute('data-chosen', 'searxng')
  await expect(page.locator('[data-no-key]')).toHaveCount(0)
  await part.getByRole('button', { name: 'Save and test' }).click()
  await expect(part).toHaveAttribute('data-chosen', 'tavily')
  await expect(page.locator('[data-no-key]')).toContainText('It has no key')
  await expect(part.locator('[data-service-test=no-key]')).toHaveText('Tavily has no key yet. Add it first, then test it here.')
  await expect(part.getByRole('button', { name: 'Save and test' })).toBeDisabled()
  await expect(about).toContainText('Credits')
  await expect(page.locator('[data-name=Access]')).toContainText('api.tavily.com')
  // The other tab hears it too.
  await expect(other.locator('[data-no-key]')).toBeVisible()
  await expect(other.locator('[data-not-saved]')).toHaveCount(0)

  await saveKeys(page)
  await expect(page.locator('[data-no-key]')).toHaveCount(0)
  await part.getByRole('button', { name: 'Save and test' }).click()
  await expect(part.locator('[data-service-test=works]')).toContainText('Tavily accepted the key.')
  expect([outside!.tavily.requests, outside!.searxng.requests]).toEqual([[], []])
  const tavily = page.locator('[data-secret=tavily]')
  await page.goto('/settings/secrets')
  await expect(tavily.locator('[data-test-says]')).toHaveText(/account has credit\.\s*Tested today \d\d:\d\d$/)
  await expect(tavily.locator('[data-unused]')).toHaveCount(0)
  await page.goto('/settings/models')
  await expect(page.locator('[data-name="Credits at Tavily"]')).toBeVisible()

  await page.goto('/plugins/web-search')
  await part.getByRole('button', { name: 'SearXNG', exact: true }).click()
  await part.getByRole('button', { name: 'Save and test' }).click()
  await expect(part.locator('[data-service-test=works]')).toContainText('SearXNG works.')
  await page.goto('/settings/models')
  await expect(page.locator('[data-name="Searches"]')).toBeVisible()
  await expect(page.locator('[data-name="Credits at Tavily"]')).toHaveCount(0)
  await page.goto('/settings/secrets')
  await expect(tavily.locator('[data-unused]')).toHaveText('Not used now, because Web search uses your SearXNG.')
  await page.getByRole('button', { name: 'Remove the key of Tavily' }).click()
  await expect(page.locator('[data-stops]')).toContainText('Web search uses your SearXNG, so nothing stops.')
  await page.getByRole('button', { name: 'Remove the key', exact: true }).click()
  await expect(tavily).toContainText('Not needed')
})

test('a blocked SearXNG does not send the words to Tavily, although it has a key', async ({ page, site, outside }) => {
  outside!.searxng.state.find = () => ({ blocked: [['google cse', 'x']] })
  const id = await ready(page, site)
  await send(page, `/api/projects/${id}/posts`, { text: 'Compare the tools' })
  await untilState(page, FIRST, 'done')
  expect([outside!.searxng.requests.length, outside!.tavily.requests.length]).toEqual([1, 0])
})
