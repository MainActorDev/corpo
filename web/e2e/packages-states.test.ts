// States of a plugin from a file that need time, a newer Corpo or another catalogue: its 7 days are over, it became damaged, or Corpo has a plugin with its name now.
import { look } from './support/look.ts'
import { inDatabase } from './support/hostile.ts'
import { chooseZip, sendPackage, zipOf } from './support/packages.ts'
import { inCatalogue, install, shelfOf } from './support/plugins.ts'
import { LAPTOP, PHONE, expect, signIn, test } from './support/test.ts'

test.use({ program: 'shelf', timezoneId: 'Asia/Jakarta' })
const DAY = 86_400_000

test('the 7 days end while he reads: nothing is installed, and the page says so with a way back', async ({ page, site }) => {
  await signIn(page, site)
  await sendPackage(page, {})
  await site.stop()
  inDatabase(site.dir, db => db.prepare('update package set created_at=?').run(Date.now() - 7 * DAY + 12_000))
  await site.start()
  await page.goto('/plugins/sample')
  await page.locator('[data-install]').waitFor()
  await page.waitForTimeout(12_500)
  // The page can hear of it before the click.
  await page.locator('[data-install]').click({ timeout: 2000 }).catch(() => {})
  await expect(page.locator('[data-not-found]')).toContainText('sample does not wait for an install any more. It was thrown away, or its 7 days are over.')
  await page.getByRole('link', { name: 'Open the plugins' }).click()
  await expect(page.locator('[data-plugin-row=sample]')).toHaveCount(0)
  await page.goto('/plugins/sample')
  await expect(page.locator('[data-not-found]')).toContainText('There is no such plugin. One from a file waits for 7 days')
})

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`a waiting file that a newer Corpo does not take can only be thrown away, on a ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    await signIn(page, site)
    await sendPackage(page, {})
    await install(page, 'sample')
    await sendPackage(page, { version: '2.0.0' })
    await sendPackage(page, { id: 'other' })
    await site.stop()
    inDatabase(site.dir, db => db.prepare(`update package_file set content=? where path='plugin.json'`).run(Buffer.from('{}')))
    await site.start()
    await page.goto('/plugins')
    await expect(page.locator('[data-plugin-row=sample]')).toContainText('New file is damaged')
    await expect(page.locator('[data-plugin-row=other]')).toContainText('Damaged')
    await look(page, 'damaged files in the list')
    await page.goto('/plugins/other')
    await expect(page.locator('[data-damaged]')).toContainText('This plugin is damaged and cannot be installed')
    await expect(page.locator('[data-install]')).toHaveCount(0)
    await look(page, 'a damaged file')
    await page.locator('[data-throw-away]').click()
    await expect(page.locator('[data-note]')).toContainText('other was thrown away.')
    await page.goto('/plugins/sample')
    await expect(page.locator('[data-damaged]')).toContainText('The new file for this plugin is damaged')
    await look(page, 'a damaged update')
    await page.locator('[data-throw-away]').click()
    await expect(page.locator('[data-note]')).toContainText('Version 1.0.0 stays installed.')
    expect((await inCatalogue(page, 'sample'))).toBeUndefined()
  })

  test(`Corpo brings a plugin with the name of one from a file: the page says why there is no update, on a ${size}`, async ({ page, site }) => {
    await page.setViewportSize(viewport)
    await signIn(page, site)
    await sendPackage(page, {})
    await install(page, 'sample')
    shelfOf(site).put({ version: '9.0.0' })
    await page.goto('/plugins')
    await expect(page.locator('[data-plugin-row=sample]')).toHaveCount(1)
    await expect(page.locator('[data-plugin-row=sample]')).not.toContainText('Update ready')
    await page.locator('[data-plugin-row=sample]').getByRole('link').click()
    await expect(page.locator('[data-other-maker]')).toContainText('To get the one that Corpo brings, remove yours first.')
    await expect(page.locator('[data-other-maker] button, [data-update], [data-install]')).toHaveCount(0)
    await look(page, 'the name of a plugin of Corpo')
    await page.locator('[data-more]').click()
    await expect(page.getByRole('menuitem')).toHaveText(['Remove'])
    await page.keyboard.press('Escape')
    await page.goto('/plugins/add')
    await chooseZip(page, zipOf({ version: '10.0.0' }))
    await expect(page.locator('[data-choose-problem]')).toHaveText('plugin.json: Corpo brings a plugin with this name itself.')
  })
}
