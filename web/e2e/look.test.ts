// Measured on every screen and state, in both sizes and both themes. The rules are those of sketches/003-technical/src/check.
import { look } from './support/look.ts'
import { FIRST, LAPTOP, PHONE, SECOND, expect, onNextPost, signIn, test, threadOf, untilState } from './support/test.ts'

for (const [size, viewport] of [['laptop', LAPTOP], ['tablet', { width: 768, height: 1024 }], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    test('every screen of the demo', async ({ page, site }) => {
      test.setTimeout(120_000)
      await page.goto('/sign-in')
      await look(page, 'sign-in')
      await page.getByRole('button', { name: 'Continue' }).click()
      await expect(page.locator('[role=alert]')).toHaveText(/password/)
      await look(page, 'sign-in, problem')
      await page.getByLabel('Password', { exact: true }).fill('x')
      await page.getByRole('button', { name: 'Continue' }).click()
      await look(page, 'code')
      await page.getByRole('button', { name: 'Use a backup code' }).click()
      await look(page, 'backup code')
      await signIn(page, site)
      const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
      await untilState(page, SECOND, 'needs_you')

      for (const [what, path, there] of [
        ['project', first.project, '[data-entry] [data-file]'], ['projects', '/projects', '[data-row]'], ['finished thread', first.path, '[data-finished]'], ['thread with a question', second.path, '[data-need]'],
        ['Needs you', '/needs', '[data-need]'], ['not found', '/none', '[data-not-found]'], ['no such thread', `${first.project}/none`, '[data-not-found]'],
        ['file', `${first.path}?file=${(await first.answer()).files[0]!.versionId}`, '[data-markdown]'],
      ] as const) {
        await page.goto(path)
        if (what === 'projects' && size === 'tablet') await page.getByRole('button', { name: 'Show projects and threads' }).click()
        await page.locator(there).filter({ visible: true }).first().waitFor()
        await look(page, what)
      }
      await page.getByRole('button', { name: 'Raw text' }).click()
      await look(page, 'raw file')

      for (const t of [first, second]) {
        await page.goto(t.path)
        await page.locator('[data-steps]').waitFor()
        for (const b of await page.locator('[data-step] > button').all()) await b.click()
        await look(page, 'open steps')
      }
      await page.locator('[data-panel] [data-composer] textarea').fill('A note')
      await onNextPost(page, '**/posts', r => r.abort())
      await page.locator('[data-panel] [data-composer] textarea').press('Enter')
      await expect(page.locator('[data-composer] [role=alert]')).toBeVisible()
      await look(page, 'failed send')
      await page.locator('[data-composer]').getByRole('button', { name: 'Try again' }).click()
      await expect(page.locator('[data-delivery]')).toBeVisible()
      await look(page, 'own message')
      await page.getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await look(page, 'stop dialog')
      await page.keyboard.press('Escape')

      await page.goto('/needs')
      await page.locator('[data-account]').click()
      await expect(page.getByRole('menu')).toBeVisible()
      await look(page, 'account menu')
      await page.keyboard.press('Escape')
      await onNextPost(page, '**/answer', r => r.abort())
      await page.getByRole('button', { name: 'Developers' }).click()
      await expect(page.locator('[data-need] [role=alert]')).toBeVisible()
      await look(page, 'failed answer')
      await page.goto(size === 'phone' ? '/projects' : first.project)
      if (size === 'tablet') await page.getByRole('button', { name: 'Show projects and threads' }).click()
      await page.locator('[data-filter]').click()
      await expect(page.getByRole('menu')).toBeVisible()
      await look(page, 'filter menu')
      await page.keyboard.press('Escape')

      await page.goto(second.path)
      await page.locator('[data-need]').waitFor()
      await site.stop()
      await expect(page.locator('[data-offline]')).toBeVisible()
      await look(page, 'connection lost')
    })

    test.describe(() => {
      test.use({ pace: 3 })
      test('while an agent works', async ({ page, site }) => {
        await signIn(page, site)
        const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
        await page.goto(second.path)
        await page.locator('[data-waits]').waitFor()
        await look(page, 'thread not started')
        await page.goto(first.project)
        await page.locator('[data-live]').waitFor()
        await look(page, 'project at work')
        await page.goto(first.path)
        await page.locator('[data-steps]').waitFor()
        await look(page, 'thread at work')
        await page.getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true }).click()
        await page.getByRole('button', { name: 'Stop the task' }).click()
        await expect(page.locator('[data-finished]')).toBeVisible()
        await expect(page.getByRole('dialog')).toHaveCount(0)
        await look(page, 'stopped thread')
        await page.goto(second.path)
        await expect(page.locator('[data-waits]')).toContainText('will not come')
        await look(page, 'thread that cannot start')
      })
    })

    test.describe(() => {
      test.use({ program: 'odd' })
      test('strange content', async ({ page, site }) => {
        await signIn(page, site)
        await untilState(page, 'Write strange files', 'done')
        const t = await threadOf(page, 'Write strange files')
        const { files } = await t.answer()
        for (const f of files) {
          await page.goto(`${t.path}?file=${f.versionId}`)
          await page.locator('[data-markdown], [data-raw]').first().waitFor()
          await look(page, f.path)
        }
        await page.goto(t.path)
        await page.locator('[data-steps]').waitFor()
        for (const b of await page.locator('[data-step] > button').all()) await b.click()
        await look(page, 'open steps with strange content')
        await page.goto((await threadOf(page, 'Work without a model')).path)
        await page.locator('[data-need]').waitFor()
        await look(page, 'question of the engine')
      })
    })

    test.describe(() => {
      test.use({ account: false })
      test('no account', async ({ page }) => {
        await page.goto('/')
        await page.locator('[data-no-account]').waitFor()
        await look(page, 'no account')
      })
    })
  })
}

test('nothing moves when the reader asked for that', async ({ page, site }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page, site)
  await untilState(page, SECOND, 'needs_you')
  await page.goto((await threadOf(page, SECOND)).path)
  await page.locator('[data-need]').waitFor()
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running').length)).toBe(0)
})
