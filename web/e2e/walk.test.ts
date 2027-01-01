// Presses every button and link that can be seen, on every screen, and expects that something happens.
import { ready, send } from './support/company.ts'
import { door, roleOf, story } from './support/outside.ts'
import { pressAll, type Screen } from './support/walk.ts'
import { FIRST, LAPTOP, PHONE, SECOND, entry, expect, signIn, test, threadOf, untilState } from './support/test.ts'

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    test('every visible button and link does something', async ({ page, site }) => {
      // Thousands of requests: 90 seconds on a quiet machine, several times that on a busy one.
      test.setTimeout(600_000)
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await signIn(page, site)
      await untilState(page, SECOND, 'needs_you')
      const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
      const file = `${first.path}?file=${(await first.answer()).files[0]!.versionId}`
      // What changes the work is looked at once elsewhere. Here it is refused, so that every screen stays as it is.
      await page.route(/\/api\/(questions\/.*\/answer|tasks\/.*\/stop|sign-out|.*\/posts)$/, r => r.request().method() === 'POST' ? r.abort() : r.continue())

      const account = () => page.locator('[data-account]').click()
      const stop = () => page.getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true }).click()
      const screens: Screen[] = [
        ['project', first.project, '[data-entry] [data-file]'], ['projects', size === 'phone' ? '/projects' : first.project, '[data-row]'], ['finished thread', first.path, '[data-finished]'],
        ['thread with a question', second.path, '[data-need]'], ['Needs you', '/needs', '[data-need]'], ['Home', '/', '[data-finished]'], ['no schedules', `${first.project}/schedules`, '[data-new]'], ['new schedule', `${first.project}/schedules/new`, '[data-schedule-form]'], ['file', file, '[data-markdown]'], ['not found', '/none', '[data-not-found]'],
        ['open step', first.path, '[data-finished]', () => page.locator('[data-kind=tool] > button').filter({ hasText: 'write_file' }).click()],
        ['written answer', '/needs', '[data-need]', () => page.getByLabel('Answer in your own words').fill('Teachers')],
        ['account menu', '/needs', '[data-need]', account],
        ['filter menu', size === 'phone' ? '/projects' : first.project, '[data-row]', () => page.locator('[data-filter]').click()],
        ['stop dialog', second.path, '[data-need]', stop],
      ]
      const { dead, pressed } = await pressAll(page, screens)
      expect(dead).toEqual([])
      expect(pressed).toBeGreaterThan(40)
    })

    test('the main way works with the keyboard alone, and focus can be seen', async ({ page, site }) => {
      await page.goto('/sign-in')
      await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
      await page.keyboard.type(site.account!.password)
      await page.keyboard.press('Enter')
      await expect(page.getByLabel('Digit 1')).toBeFocused()
      await page.keyboard.type(site.code())
      await expect(page).not.toHaveURL(/sign-in/)
      await untilState(page, SECOND, 'needs_you')
      await page.goto('/needs')
      await page.locator('[data-need]').waitFor()
      const missing: string[] = []
      let reached = false
      for (let i = 0; i < 20 && !reached; i++) {
        await page.keyboard.press('Tab')
        await page.waitForFunction(() => document.getAnimations().every(a => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'))
        const at = await page.evaluate(() => { const e = document.activeElement as HTMLElement; const s = getComputedStyle(e); return { name: (e.getAttribute('aria-label') || e.innerText || e.tagName).trim(), ring: s.boxShadow.replace(/rgba\(0, 0, 0, 0\)[^,]*(, )?/g, '').trim() !== '' && s.boxShadow !== 'none' || s.outlineStyle !== 'none' } })
        if (!at.ring) missing.push(at.name)
        reached = at.name === 'Developers'
      }
      expect(missing).toEqual([])
      expect(reached).toBe(true)
      await page.keyboard.press('Enter')
      await expect(page.locator('[data-nothing]')).toBeVisible()
      // A menu gives the focus back to its button.
      await page.locator('[data-account]').focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('menu')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.locator('[data-account]')).toBeFocused()
      // Into a file and back, and into a thread and back, with the focus where it was.
      if (size === 'laptop') {
        const { path, project } = await threadOf(page, FIRST)
        await page.goto(path)
        const file = page.locator('[data-files] [data-file]')
        await file.focus()
        await page.keyboard.press('Enter')
        await expect(page.getByRole('link', { name: 'Back to the thread' })).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(file).toBeFocused()
        await page.goto(project)
        const link = page.locator('[data-thread]').first()
        await link.focus()
        await page.keyboard.press('Enter')
        await expect(page.locator('[data-panel] h2')).toBeFocused()
        await page.getByRole('link', { name: 'Close thread' }).press('Enter')
        await expect(link).toBeFocused()
      }
    })
  })
}

test.describe(() => {
  test.use({ program: 'real' })
  test('changes of state are said aloud, clocks are not', async ({ page, site, outside }) => {
    // The agents wait at a door, so nothing changes before somebody listens.
    const work = door()
    outside!.answer = async r => {
      if (roleOf(r) === 'researcher') await work.wait()
      return story(r)
    }
    const id = await ready(page, site)
    await send(page, `/api/projects/${id}/posts`, { text: 'Compare the tools, then write a brief' })
    await work.arrived
    await page.goto(`/projects/${id}`)
    await expect(entry(page, FIRST)).toHaveAttribute('data-state', 'working')
    await page.evaluate(() => {
      const w = window as unknown as { heard: string[] }
      w.heard = []
      new MutationObserver(list => { for (const m of list) { const e = (m.target.nodeType === 1 ? m.target as Element : m.target.parentElement)?.closest('[aria-live], [role=status], [role=alert], [role=log]'); if (e) w.heard.push(e.textContent!.trim()) } }).observe(document.body, { childList: true, subtree: true, characterData: true })
    })
    // A clock runs meanwhile.
    const before = await entry(page, FIRST).innerText()
    await expect.poll(() => entry(page, FIRST).innerText()).not.toBe(before)
    work.open()
    await untilState(page, SECOND, 'needs_you')
    await expect(page.locator('[data-count]')).toBeVisible()
    const heard = () => page.evaluate(() => (window as unknown as { heard: string[] }).heard)
    await expect.poll(async () => (await heard()).join('\n')).toMatch(/Product Manager needs you|Needs you/)
    expect((await heard()).filter(t => /\d:\d\d/.test(t))).toEqual([])
  })
})
