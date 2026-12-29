import type { SessionsAnswer } from '../../server/src/api-types.ts'
import { api, expect, onNextPost, signIn, test } from './support/test.ts'

test.use({ program: 'real' })
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1'

test('devices: this one is named, one ends at once, and all others end after a question', async ({ page, site, browser }) => {
  const others = await Promise.all([IPHONE, undefined, undefined].map(async userAgent => (await browser.newContext({ baseURL: site.origin, ...(userAgent ? { userAgent } : {}) })).newPage()))
  for (const p of others) await signIn(p, site)
  await signIn(page, site)
  await page.goto('/settings/profile')
  const rows = page.locator('[data-device]')
  await expect(rows).toHaveCount(4)
  await expect(rows.filter({ hasText: 'This device' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'This device' }).getByRole('button')).toHaveCount(0)
  await expect(page.locator('[data-name=Name]')).toContainText(site.account!.name)
  await expect(page.locator('[data-name=Name]').getByRole('textbox')).toHaveCount(0)
  // Three codes of the app at most fit into a test, the rest were backup codes.
  const me = await (await page.request.get('/api/me')).json() as { backupCodesLeft: number }
  await expect(page.locator('[data-name="Backup codes"]')).toContainText(`${me.backupCodesLeft} left`)
  await expect(page.locator('[data-name="Password and authenticator"]')).toContainText('pnpm account:reset')

  await rows.filter({ hasText: 'Safari on iPhone' }).getByRole('button').click()
  await expect(rows).toHaveCount(3)
  await expect(others[0]!).toHaveURL(/\/sign-in\?/)
  await expect(page.locator('h3', { hasText: 'Signed-in devices' })).toBeFocused()

  await page.locator('[data-name="Signed-in devices"]').getByRole('button', { name: 'Sign out all others' }).click()
  await expect(page.getByRole('dialog')).toContainText('2 devices are signed out at once. This one stays signed in.')
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect((await api<SessionsAnswer>(page, '/api/sessions')).sessions).toHaveLength(3)
  await page.locator('[data-name="Signed-in devices"]').getByRole('button', { name: 'Sign out all others' }).click()
  // The first try gets lost.
  await onNextPost(page, '**/end-others', r => r.abort())
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out all others' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Not signed out.')
  await page.getByRole('dialog').getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(rows).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Sign out all others' })).toHaveCount(0)
  for (const p of others) await expect(p).toHaveURL(/\/sign-in\?/)
  expect((await api<SessionsAnswer>(page, '/api/sessions')).sessions.map(s => s.current)).toEqual([true])
  for (const p of others) await p.context().close()
})

test('a device that was gone already just leaves the list', async ({ page, site, browser }) => {
  const other = await (await browser.newContext({ baseURL: site.origin, userAgent: IPHONE })).newPage()
  await signIn(other, site)
  await signIn(page, site)
  // The page asks for the list more than once while it opens. It keeps the old one until the button is pressed.
  const old = await (await page.request.get('/api/sessions')).text()
  let pressed = false
  await page.route('**/api/sessions', r => pressed ? r.continue() : r.fulfill({ contentType: 'application/json', body: old }))
  await page.route('**/api/sessions/*/end', r => { pressed = true; return r.continue() })
  await page.goto('/settings/profile')
  await expect(page.locator('[data-device]')).toHaveCount(2)
  await other.request.post('/api/sign-out', { data: {}, headers: { origin: site.origin } })
  await page.getByRole('button', { name: /^Sign out Safari on iPhone/ }).click()
  await expect(page.locator('[data-device]')).toHaveCount(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await other.context().close()
})

test('theme and text size are chosen under Appearance and stay', async ({ page, site }) => {
  await signIn(page, site)
  await page.goto('/settings/appearance')
  const classes = () => page.evaluate(() => document.documentElement.className)
  const light = page.getByRole('radio', { name: 'Light' })
  await light.click()
  await expect(light).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: 'Large' }).click()
  const size = () => page.locator('[data-name=Example] [data-chat-text]').evaluate(e => getComputedStyle(e).fontSize)
  expect([await classes(), await size()]).toEqual(['large-chats', '18px'])
  await page.reload()
  await expect(light).toHaveAttribute('aria-checked', 'true')
  expect([await classes(), await size()]).toEqual(['large-chats', '18px'])
  await page.getByRole('button', { name: 'Normal' }).click()
  await light.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeFocused()
  expect([await classes(), await size()]).toEqual(['dark', '14px'])
})
