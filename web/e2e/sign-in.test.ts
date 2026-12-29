import { FIRST, SECOND, expect, signIn, test, theProject, threadOf, typeSignIn, untilState } from './support/test.ts'

const alert = '[role=alert]'

test('a wrong sign-in goes back to the first step, and says what the server says', async ({ page, site }) => {
  await page.goto('/sign-in')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.locator(alert)).toHaveText('Enter your password.')
  await typeSignIn(page, site, { password: 'not the password' })
  await expect(page.locator(alert)).toHaveText('The password or code is wrong, or the code was already used.')
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('')
  await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
  // The first step only collects: nothing was sent and nothing is called right.
  let sent = 0
  page.on('request', r => { if (r.url().endsWith('/api/sign-in')) sent++ })
  await page.getByLabel('Password', { exact: true }).fill('still wrong')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible()
  await expect(page.getByText('Password and code are checked together.')).toBeVisible()
  expect(sent).toBe(0)
  await page.getByRole('button', { name: 'Back to password' }).click()
  await typeSignIn(page, site, { code: site.backupCode() })
  // Which page comes first depends on how far the demo is.
  await expect(page).toHaveURL(/\/(projects|needs)/)
})

test('five wrong tries: the page says how long to wait', async ({ page, site }) => {
  await page.goto('/sign-in')
  for (let i = 0; i < 5; i++) {
    await typeSignIn(page, site, { password: `wrong ${i}`, code: '000000' })
    await expect(page.locator(alert)).toContainText('is wrong')
  }
  await typeSignIn(page, site)
  await expect(page.locator(alert)).toHaveText('Too many wrong tries. Try again in 15 minutes.')
})

test.describe('without an account', () => {
  test.use({ account: false, strict: true })
  test('the page shows the command that makes one', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('[data-no-account]')).toContainText('pnpm account:create')
    await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'I created it' }).click()
    await expect(page.getByRole('button', { name: 'I created it' })).toBeEnabled()
    await expect(page.locator('[data-no-account]')).toBeVisible()
  })
})

test('sign-in leads back to the page that was asked for', async ({ page, site, browser }) => {
  const other = await (await browser.newContext({ baseURL: site.origin })).newPage()
  await signIn(other, site)
  const { path } = await threadOf(other, SECOND)
  await page.goto(path)
  await expect(page).toHaveURL(/\/sign-in\?to=/)
  await typeSignIn(page, site)
  await expect(page).toHaveURL(path)
  await expect(page.locator('[data-panel]').getByRole('heading', { name: SECOND })).toBeVisible()
  await other.context().close()
})

test('a return address outside the app is refused', async ({ page, site }) => {
  for (const to of ['https://evil.example/', '//evil.example/a', '/\\evil.example', '/%5Cevil.example/..//evil.example', 'javascript:alert(1)']) {
    await page.context().clearCookies()
    await page.goto(`/sign-in?to=${encodeURIComponent(to)}`)
    await typeSignIn(page, site, { code: site.backupCode() })
    await expect(page, to).not.toHaveURL(/sign-in/)
    expect(new URL(page.url()).origin, to).toBe(site.origin)
    // Not only the same site: a page of the app, never an address made from the outside one.
    if (!to.includes('%5C')) await expect(page, to).toHaveURL(/^http:\/\/[^/]+\/(needs|projects)(\/[\w-]+)?$/)
  }
})

test('sign-out ends the session and takes the texts with it', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto(`/projects/${(await theProject(page)).project.id}`)
  await page.getByLabel('Message the project').fill('Half a thought')
  await page.locator('[data-account]').click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/sign-in$/)
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('Half')
  expect((await page.request.get('/api/projects')).status()).toBe(401)
  await page.goBack()
  await expect(page).toHaveURL(/\/sign-in/)
  await expect(page.locator('body')).not.toContainText(FIRST)
})

for (const how of ['sign-out', 'end elsewhere'] as const) {
  test(`${how} empties the line for screen readers`, async ({ page, site }) => {
    await signIn(page, site)
    await page.goto(`/projects/${(await theProject(page)).project.id}`)
    await page.getByLabel('Message the project').fill('Is there any news')
    await page.keyboard.press('Enter')
    // It is out of sight, so nobody would notice that names of tasks and files stay in the page.
    await expect(page.locator('[data-said]')).not.toBeEmpty()
    if (how === 'sign-out') {
      await page.locator('[data-account]').click()
      await page.getByRole('menuitem', { name: 'Sign out' }).click()
    } else await page.evaluate(() => fetch('/api/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }))
    await expect(page).toHaveURL(/\/sign-in/)
    await expect(page.locator('[data-said]')).toBeEmpty()
  })
}

test('a sign-out that does not reach the server says so', async ({ page, site }) => {
  await signIn(page, site)
  await page.route('**/api/sign-out', r => r.abort())
  await page.locator('[data-account]').click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page.locator('[data-sign-out-failed]')).toContainText('You are still signed in')
})

test('a session ended elsewhere leads to sign-in and back', async ({ page, site, browser }) => {
  await signIn(page, site)
  const { path } = await threadOf(page, FIRST)
  await page.goto(path)
  await expect(page.locator('[data-panel]')).toBeVisible()
  const other = await (await browser.newContext({ baseURL: site.origin })).newPage()
  await signIn(other, site)
  await other.evaluate(() => fetch('/api/sessions/end-others', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }))
  await expect(page).toHaveURL(/\/sign-in\?/)
  await expect(page.locator('[data-over]')).toBeVisible()
  await typeSignIn(page, site)
  await expect(page).toHaveURL(path)
  await other.context().close()
})

test('unknown addresses say so and lead back', async ({ page, site }) => {
  await signIn(page, site)
  const { project } = await theProject(page)
  const { path } = await threadOf(page, FIRST)
  const id = path.split('/').at(-1)!
  await untilState(page, FIRST, 'done')
  for (const [address, back, leads] of [
    ['/nothing/here', 'Go to the start', /needs|projects/],
    ['/projects/none', 'Open the projects', /\/projects/],
    [`/projects/none/${id}`, 'Open the projects', /\/projects/],
    [`/projects/${project.id}/none`, 'Open the project chat', new RegExp(`${project.id}$`)],
    [`/projects/${project.id}/${project.chatThreadId}`, 'Open the project chat', new RegExp(`${project.id}$`)],
    [`${path}?file=none`, 'Back to the thread', new RegExp(`${id}$`)],
  ] as const) {
    await page.goto(address)
    await expect(page.locator('[data-not-found]'), address).toBeVisible()
    await page.getByRole('link', { name: back }).click()
    await expect(page, address).toHaveURL(leads)
  }
})

test('the theme starts dark, is remembered, and is right before the first paint', async ({ page, site }) => {
  await signIn(page, site)
  const isDark = () => page.evaluate(() => document.documentElement.classList.contains('dark'))
  expect(await isDark()).toBe(true)
  await page.locator('[data-account]').click()
  await page.getByRole('menuitem', { name: 'Use light theme' }).click()
  expect(await isDark()).toBe(false)
  // The class is already gone when the body starts, long before the app runs.
  await page.addInitScript(() => {
    new MutationObserver((_, o) => {
      if (!document.body) return
      o.disconnect()
      ;(window as unknown as { first: string }).first = document.documentElement.className
    }).observe(document, { childList: true, subtree: true })
  })
  await page.reload()
  expect(await page.evaluate(() => (window as unknown as { first: string }).first)).not.toContain('dark')
  await expect(page.locator('[data-account]')).toBeVisible()
  expect(await isDark()).toBe(false)
})
