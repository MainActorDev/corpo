import { FIRST, LAPTOP, PHONE, SECOND, entry, expect, signIn, test } from './support/test.ts'

test.use({ strict: true, pace: 0.6, hold: 1 })

for (const [name, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test(`whole story on a ${name}`, async ({ page, site }) => {
    const phone = name === 'phone'
    await page.setViewportSize(viewport)
    await signIn(page, site)

    // The start page is Home, and the menu leads to the project.
    await expect(page).toHaveURL(/\/$/)
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Projects' }).click()
    if (phone) {
      await expect(page).toHaveURL(/\/projects$/)
      await page.getByRole('navigation', { name: 'Projects and threads' }).getByRole('link', { name: 'Landing page', exact: true }).click()
    }
    await expect(page).toHaveURL(/\/projects\/[\w-]+$/)
    const first = entry(page, FIRST)
    await expect(first).toHaveAttribute('data-state', 'working')
    await expect(first.locator('[data-runline]')).toContainText(/\d:\d\d of 30:00.*of 1M tokens.*of \$1\.00/)
    await first.locator('[data-thread]').click()

    // The steps of the first task appear one by one.
    const panel = page.locator('[data-panel]')
    await expect(panel.getByRole('heading', { name: FIRST })).toBeVisible()
    await expect(panel.locator('[data-kind=tool]').first()).toBeVisible()
    const early = await panel.locator('[data-step]').count()
    site.go()
    await expect(panel.locator('[data-state-of-step=failed]')).toContainText('docs/notes.md')
    await expect(panel.locator('[data-doing]').filter({ visible: true })).toHaveText('Finished', { timeout: 20_000 })
    expect(await panel.locator('[data-step]').count()).toBeGreaterThan(early)
    await expect(panel.locator('[data-finished]')).toContainText('finished')

    // The second thread got the file.
    if (phone) {
      await page.getByRole('link', { name: 'Back to the project chat' }).click()
      await entry(page, SECOND).locator('[data-thread]').click()
    } else await page.getByRole('navigation', { name: 'Projects and threads' }).getByRole('link', { name: SECOND }).click()
    await expect(panel.locator('[data-input]')).toHaveText(/got\s*docs\/comparison\.md\s*version 1 from Researcher/)
    await panel.locator('[data-input] a').click()
    const file = page.locator('[data-open-file]')
    await expect(file.getByRole('heading', { name: 'Three ways to build the landing page' })).toBeVisible()
    await expect(file.getByRole('cell', { name: 'Static site' })).toBeVisible()
    await file.getByRole('button', { name: 'Raw text' }).click()
    await expect(file.locator('[data-raw]')).toContainText('| Static site |')
    await file.getByRole('link', { name: 'Back to the thread' }).click()

    // The question comes up by itself, in the menu and on Needs you.
    await expect(panel.getByRole('group', { name: 'Open question' })).toContainText('Who should the landing page speak to first?')
    if (phone) {
      await page.getByRole('link', { name: 'Back to the project chat' }).click()
      await page.getByRole('link', { name: 'All projects and threads' }).click()
    }
    await expect(page.locator('[data-count]')).toHaveText('1 open')
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Needs you' }).click()
    await expect(page).toHaveTitle('(1) Needs you - Corpo')
    await page.locator('[data-need]').getByRole('button', { name: 'Developers' }).click()
    await expect(page.locator('[data-nothing]')).toBeVisible()
    await expect(page.locator('[data-count]')).toHaveCount(0)

    // The brief appears in the project chat.
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Projects' }).click()
    if (phone) await page.getByRole('navigation', { name: 'Projects and threads' }).getByRole('link', { name: 'Landing page', exact: true }).click()
    const second = entry(page, SECOND)
    await expect(second).toHaveAttribute('data-state', 'done', { timeout: 20_000 })
    await second.locator('[data-file="docs/brief.md"]').click()
    await expect(file.getByRole('heading', { name: 'Landing page brief' })).toBeVisible()
    await expect(file.locator('[data-markdown]')).toContainText('Who it is for: Developers')
  })
}
