import type { BrowserContext, Page } from '@playwright/test'
import { KEYS, keyOf, saveKeys, saveProvider, theModels, useTavily } from './support/company.ts'
import { expect, onNextPost, signIn, test } from './support/test.ts'

test.use({ program: 'real' })
const row = (page: Page) => page.locator('[data-secret=tavily]')
const says = (page: Page) => row(page).locator('[data-test-says]')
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
  await saveProvider(page)
  await useTavily(page)
  await page.goto('/settings/secrets')
  await expect(page.locator('[data-models-elsewhere]')).toContainText('The keys of AI providers are under AI models.')
  await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
  await expect(field(page)).toBeFocused()
  await field(page).fill(KEYS.tavily)
  await page.getByRole('button', { name: 'Save and test' }).click()
  await expect(says(page)).toContainText('Tavily accepted the key. This does not show whether the account has credit.')
  expect(await keyOf(page, 'tavily')).toMatchObject({ saved: true, lastTest: { result: 'works' } })
  await expect(page.locator('[data-key-form]')).toHaveCount(0)
  for (const [status, result, words] of [[401, 'refused', 'Tavily did not accept this key'], [500, 'unclear', 'did not say whether the key is right']] as const) {
    outside!.tavily.state.usageStatus = status
    await page.getByRole('button', { name: 'Test the key of Tavily' }).click()
    await expect(says(page)).toContainText(words)
    await expect(says(page)).toHaveAttribute('data-result', result)
  }
  // The new key takes the place of the old one, with a test of its own. The old one is not shown.
  outside!.tavily.state.usageStatus = 200
  await page.getByRole('button', { name: 'Replace the key of Tavily' }).click()
  await expect(field(page)).toHaveValue('')
  await field(page).fill(`${KEYS.tavily}-new`)
  await field(page).press('Enter')
  await expect(says(page)).toContainText('accepted')

  // Nobody answers there any more.
  await outside!.close()
  await page.getByRole('button', { name: 'Test the key of Tavily' }).click()
  await expect(says(page)).toContainText('Tavily could not be reached, so the key is not tested')
  const remove = page.getByRole('button', { name: 'Remove the key of Tavily' })
  await remove.click()
  await expect(page.locator('[data-stops]')).toContainText('Researcher can no longer search the web')
  await page.getByRole('button', { name: 'Keep it' }).click()
  expect((await keyOf(page, 'tavily')).saved).toBe(true)
  await expect(remove).toBeFocused()
  await remove.click()
  await page.getByRole('button', { name: 'Remove the key', exact: true }).click()
  await expect(row(page)).toHaveAttribute('data-saved', 'false')
  await expect(row(page)).toContainText('Agents work without web search')
})

/** Opens the form for z.ai, filled as far as it goes without a key. */
async function openForm(page: Page) {
  await page.goto('/settings/models')
  await page.getByLabel('Service', { exact: true }).selectOption('z.ai')
}
const key = (page: Page) => page.locator('#p-key')

test('a planted key is found only in the request that saves it', async ({ page, site, context }) => {
  const heard = listen(context)
  await signIn(page, site)
  await openForm(page)
  await expect(key(page)).toHaveAttribute('type', 'password')
  await expect(key(page)).toHaveAttribute('autocomplete', 'off')
  expect(await find(page, heard)).toEqual([])
  await key(page).fill(KEYS.zai)
  // The search works: while it is typed, the key is in the field and nowhere else.
  expect(await find(page, heard)).toEqual(['a field'])

  // The save does not arrive. The field is empty again, and nothing of the key is left.
  await onNextPost(page, '**/api/providers', r => r.abort())
  await page.getByRole('button', { name: 'Save and test' }).click()
  await expect(page.locator('[data-form] [role=alert]')).toHaveText('Not saved. The server cannot be reached. Paste the key again.')
  await expect(key(page)).toHaveValue('')
  expect(await find(page, heard)).toEqual(['body /api/providers'])
  // One that cannot be a key is not even sent.
  await key(page).fill(`${KEYS.zai} with a space`)
  await key(page).press('Enter')
  await expect(page.locator('[data-form] [role=alert]')).toContainText('That is not a key.')
  await expect(key(page)).toHaveValue('')
  expect((await theModels(page)).providers).toEqual([])

  await key(page).fill(KEYS.zai)
  await key(page).press('Enter')
  await expect(page.locator('[data-model] [data-test-says]')).toContainText('answered a real call')
  await page.goto('/settings/secrets')
  await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
  await field(page).fill(KEYS.tavily)
  await field(page).press('Enter')
  await expect(says(page)).toContainText('accepted')
  for (const path of ['/settings/secrets', '/settings/models', '/plugins/web-search', '/']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.locator('[data-loading]')).toHaveCount(0)
    expect(await find(page, heard), path).toEqual(['body /api/providers', 'body /api/keys/tavily'])
  }
  expect(Object.values(KEYS).filter(k => site.output.includes(k.slice(-8))), 'the log of the server').toEqual([])
})

test('a key that was typed and not saved is gone after Cancel, a reload and another page', async ({ page, site, context }) => {
  const heard = listen(context)
  await signIn(page, site)
  await page.goto('/settings/models')
  for (const leave of [
    () => page.getByRole('button', { name: 'Cancel' }).click().then(() => page.getByRole('button', { name: 'Add a provider' }).click()),
    () => page.reload(),
    () => page.getByRole('link', { name: /^Limits/ }).click().then(() => page.goBack()),
  ]) {
    await key(page).fill(KEYS.zai)
    await leave()
    await expect(key(page)).toHaveValue('')
    expect(await find(page, heard)).toEqual([])
  }
})

test('the ways out lead to the services, in a new tab and without a referrer', async ({ page, site, context, trouble }) => {
  const asked: { url: string; referer: string | undefined }[] = []
  await context.route(/^https:/, r => {
    asked.push({ url: r.request().url(), referer: r.request().headers().referer })
    return r.fulfill({ contentType: 'text/html', body: '<title>outside</title>' })
  })
  await signIn(page, site)
  const PAGES = [['z.ai', 'https://z.ai/manage-apikey/apikey-list'], ['OpenAI', 'https://platform.openai.com/api-keys'], ['DeepSeek', 'https://platform.deepseek.com/api_keys'], ['Tavily', 'https://app.tavily.com/']] as const
  for (const [who, url] of PAGES) {
    await page.goto(who === 'Tavily' ? '/settings/secrets' : '/settings/models')
    if (who === 'Tavily') await page.getByRole('button', { name: 'Add the key of Tavily' }).click()
    else await page.getByLabel('Service', { exact: true }).selectOption(who)
    const [tab] = await Promise.all([context.waitForEvent('page'), page.getByRole('link', { name: `Make a key at ${who}` }).click()])
    await tab.waitForURL(url)
    expect(await tab.evaluate(() => [document.referrer, window.opener])).toEqual(['', null])
    await tab.close()
  }
  expect(asked.filter(a => !a.url.endsWith('favicon.ico'))).toEqual(PAGES.map(([, url]) => ({ url, referer: undefined })))
  // These are the only addresses outside that the pages may ask for.
  expect(trouble.elsewhere.splice(0).every(u => PAGES.some(([, url]) => new URL(url).origin === new URL(u).origin))).toBe(true)
})

test('a test whose answer is lost can be asked for again, and the key stays saved', async ({ page, site }) => {
  await signIn(page, site)
  await saveKeys(page)
  await page.goto('/settings/secrets')
  await expect(says(page)).toHaveText('Saved, and not tested yet.')
  await onNextPost(page, '**/api/keys/tavily/test', r => r.abort())
  await page.getByRole('button', { name: 'Test the key of Tavily' }).click()
  await expect(row(page).getByRole('alert')).toContainText('The key is saved, but the test did not run.')
  await row(page).getByRole('button', { name: 'Try again' }).click()
  await expect(says(page)).toContainText('accepted')
  await expect(row(page).getByRole('alert')).toHaveCount(0)
})
