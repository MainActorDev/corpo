import type { BrowserContext, Page } from '@playwright/test'
import { KEYS, keyOf, makeProject, saveKeys, useTavily } from './support/company.ts'
import { expect, onNextPost, signIn, test } from './support/test.ts'

test.use({ program: 'real' })
const row = (page: Page, name: 'zai' | 'tavily') => page.locator(`[data-secret=${name}]`)
const says = (page: Page, name: 'zai' | 'tavily') => row(page, name).locator('[data-test-says]')
const field = (page: Page) => page.locator('#key-value')

/** Everything that leaves this browser or is written down in it. */
function listen(context: BrowserContext) {
  const heard: { where: string; text: string }[] = []
  context.on('request', r => { heard.push({ where: `address ${r.method()}`, text: r.url() }, { where: `headers ${new URL(r.url()).pathname}`, text: JSON.stringify(r.headers()) }, { where: `body ${new URL(r.url()).pathname}`, text: r.postData() ?? '' }) })
  context.on('response', r => { if (r.url().includes('/api/') && !r.url().includes('/api/live')) void r.text().then(text => heard.push({ where: `answer ${new URL(r.url()).pathname}`, text }), () => {}) })
  context.on('console', m => { heard.push({ where: 'console', text: m.text() }) })
  return heard
}
/** Where any part of a key can be seen: at least its last eight characters. */
async function find(page: Page, heard: { where: string; text: string }[]): Promise<string[]> {
  const inPage = await page.evaluate(() => ({
    'the page': document.documentElement.outerHTML,
    'a field': [...document.querySelectorAll<HTMLInputElement>('input, textarea, select')].map(e => e.value).join('\n'),
    'session storage': JSON.stringify(sessionStorage), 'local storage': JSON.stringify(localStorage), cookies: document.cookie, history: JSON.stringify(history.state), address: location.href, title: document.title,
  }))
  const all = [...heard, ...Object.entries(inPage).map(([where, text]) => ({ where, text }))]
  const parts = Object.values(KEYS).map(k => k.slice(-8))
  return [...new Set(all.filter(x => parts.some(p => x.text.includes(p))).map(x => x.where))]
}

test('each of the four test results is said in plain words, then replace and remove', async ({ page, site, outside }) => {
  await signIn(page, site)
  const project = await makeProject(page)
  await useTavily(page)
  await page.goto('/settings/secrets')
  // The first key is asked for without a click.
  await field(page).fill(KEYS.zai)
  await page.getByRole('button', { name: 'Save and test' }).click()
  await expect(says(page, 'zai')).toContainText('z.ai accepted the key. This does not show whether the account has credit.')
  expect(await keyOf(page, 'zai')).toMatchObject({ saved: true, lastTest: { result: 'works' } })
  await expect(page.locator('[data-key-form]')).toHaveCount(0)
  for (const [status, result, words] of [[401, 'refused', 'z.ai did not accept this key'], [500, 'unclear', 'did not say whether the key is right']] as const) {
    outside!.zai.state.modelsStatus = status
    await page.getByRole('button', { name: 'Test the key of z.ai' }).click()
    await expect(says(page, 'zai')).toContainText(words)
    await expect(says(page, 'zai')).toHaveAttribute('data-result', result)
  }
  outside!.tavily.state.usageStatus = 403
  await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
  await expect(field(page)).toBeFocused()
  await field(page).fill(KEYS.tavily)
  await field(page).press('Enter')
  await expect(says(page, 'tavily')).toContainText('Tavily did not accept this key')

  // The new key takes the place of the old one, with a test of its own. The old one is not shown.
  outside!.zai.state.modelsStatus = 200
  await page.getByRole('button', { name: 'Replace the key of z.ai' }).click()
  await expect(field(page)).toHaveValue('')
  await field(page).fill(`${KEYS.zai}-new`)
  await field(page).press('Enter')
  await expect(says(page, 'zai')).toContainText('accepted')
  expect(outside!.zai.headers.at(-1)!.authorization).toBe(`Bearer ${KEYS.zai}-new`)

  // Nobody answers there any more.
  await outside!.close()
  await page.getByRole('button', { name: 'Test the key of z.ai' }).click()
  await expect(says(page, 'zai')).toContainText('z.ai could not be reached, so the key is not tested')

  const remove = page.getByRole('button', { name: 'Remove the key of z.ai' })
  await remove.click()
  await expect(page.locator('[data-stops]')).toContainText('Researcher, Product Manager and Coordinator stop before their next step')
  await page.getByRole('button', { name: 'Keep it' }).click()
  expect((await keyOf(page, 'zai')).saved).toBe(true)
  await expect(remove).toBeFocused()
  await remove.click()
  await page.getByRole('button', { name: 'Remove the key', exact: true }).click()
  await expect(row(page, 'zai')).toHaveAttribute('data-saved', 'false')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove the key of Tavily' }).click()
  await expect(page.locator('[data-stops]')).toContainText('Researcher can no longer search the web')
  await page.getByRole('button', { name: 'Remove the key', exact: true }).click()
  await expect(row(page, 'tavily')).toContainText('Agents work without web search')
  await page.goto(`/projects/${project}`)
  await expect(page.locator('[data-add-key]')).toBeVisible()
})

test('a planted key is found only in the request that saves it', async ({ page, site, context }) => {
  const heard = listen(context)
  await signIn(page, site)
  await page.goto('/settings/secrets')
  await expect(field(page)).toHaveAttribute('type', 'password')
  await expect(field(page)).toHaveAttribute('autocomplete', 'off')
  expect(await find(page, heard)).toEqual([])
  await field(page).fill(KEYS.zai)
  // The search works: while it is typed, the key is in the field and nowhere else.
  expect(await find(page, heard)).toEqual(['a field'])

  // The save does not arrive. The field is empty again, and nothing of the key is left.
  await onNextPost(page, '**/api/keys/zai', r => r.abort())
  await page.getByRole('button', { name: 'Save and test' }).click()
  await expect(page.locator('[data-key-form] [role=alert]')).toHaveText('The key was not saved. The server cannot be reached. Paste it again.')
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toBeFocused()
  expect(await find(page, heard)).toEqual(['body /api/keys/zai'])
  // One that cannot be a key is not even sent.
  await field(page).fill(`${KEYS.zai} with a space`)
  await field(page).press('Enter')
  await expect(page.locator('[data-key-form] [role=alert]')).toContainText('That is not a key.')
  await expect(field(page)).toHaveValue('')
  expect((await keyOf(page, 'zai')).saved).toBe(false)

  await field(page).fill(KEYS.zai)
  await field(page).press('Enter')
  await expect(says(page, 'zai')).toContainText('accepted')
  await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
  await field(page).fill(KEYS.tavily)
  await field(page).press('Enter')
  await expect(says(page, 'tavily')).toContainText('accepted')
  for (const path of ['/settings/secrets', '/settings/models', '/plugins/web-search', '/']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.locator('[data-loading]')).toHaveCount(0)
    expect(await find(page, heard), path).toEqual(['body /api/keys/zai', 'body /api/keys/tavily'])
  }
  expect(Object.values(KEYS).filter(k => site.output.includes(k.slice(-8))), 'the log of the server').toEqual([])
})

test('a key that was typed and not saved is gone after Cancel, a reload and another page', async ({ page, site, context }) => {
  const heard = listen(context)
  await signIn(page, site)
  await page.goto('/settings/secrets')
  for (const leave of [
    () => page.getByRole('button', { name: 'Cancel' }).click().then(() => page.getByRole('button', { name: 'Add the key of z.ai' }).click()),
    () => page.reload(),
    () => page.getByRole('link', { name: /^Limits/ }).click().then(() => page.goBack()),
  ]) {
    await field(page).fill(KEYS.zai)
    await leave()
    await expect(field(page)).toHaveValue('')
    expect(await find(page, heard)).toEqual([])
  }
})

test('the ways out lead to the two services, in a new tab and without a referrer', async ({ page, site, context, trouble }) => {
  const asked: { url: string; referer: string | undefined }[] = []
  await context.route(/^https:/, r => {
    asked.push({ url: r.request().url(), referer: r.request().headers().referer })
    return r.fulfill({ contentType: 'text/html', body: '<title>outside</title>' })
  })
  await signIn(page, site)
  await page.goto('/settings/secrets')
  await expect(page.locator('#key-help')).toContainText('It must be a pay-as-you-go key')
  await expect(page.locator('#key-help')).toContainText('Do not use a key of the Coding Plan: its terms do not allow this use.')
  for (const [who, url] of [['z.ai', 'https://z.ai/manage-apikey/apikey-list'], ['Tavily', 'https://app.tavily.com/']] as const) {
    if (who === 'Tavily') await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
    const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: `Make a key at ${who}` }).click()])
    await tab.waitForURL(url)
    expect(await tab.evaluate(() => [document.referrer, window.opener])).toEqual(['', null])
    await tab.close()
  }
  expect(asked.filter(a => !a.url.endsWith('favicon.ico'))).toEqual([{ url: 'https://z.ai/manage-apikey/apikey-list', referer: undefined }, { url: 'https://app.tavily.com/', referer: undefined }])
  // These two are the only addresses outside that this page may ask for.
  expect(trouble.elsewhere.splice(0).every(u => /^https:\/\/(z\.ai|app\.tavily\.com)\//.test(u))).toBe(true)
})

test('a test whose answer is lost can be asked for again, and the key stays saved', async ({ page, site }) => {
  await signIn(page, site)
  await saveKeys(page)
  await page.goto('/settings/secrets')
  await expect(says(page, 'zai')).toHaveText('Saved, and not tested yet.')
  await onNextPost(page, '**/api/keys/zai/test', r => r.abort())
  await page.getByRole('button', { name: 'Test the key of z.ai' }).click()
  await expect(row(page, 'zai').getByRole('alert')).toContainText('The key is saved, but the test did not run.')
  await row(page, 'zai').getByRole('button', { name: 'Try again' }).click()
  await expect(says(page, 'zai')).toContainText('accepted')
  await expect(row(page, 'zai').getByRole('alert')).toHaveCount(0)
})
