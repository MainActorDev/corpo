// Presses every button and link that can be seen, on every screen, and expects that something happens.
import type { Page } from '@playwright/test'
import { FIRST, LAPTOP, PHONE, SECOND, expect, signIn, test, threadOf, untilState } from './support/test.ts'

const CONTROLS = 'button, a[href], [role=menuitem], [role=button]'
/** What the page looks like, with the place of the focus left out: that moves on every click. */
const state = (page: Page) => page.evaluate(() => {
  const copy = document.body.cloneNode(true) as HTMLElement
  for (const e of copy.querySelectorAll('[data-said]')) e.remove()
  const scrolled = [...document.querySelectorAll('[data-scroll]')].map(e => Math.round(e.scrollTop)).join()
  return `${location.href}\n${document.documentElement.className}\n${scrolled}\n${copy.innerHTML}`
})
const controls = (page: Page) => page.evaluate(sel => {
  // An open dialog or menu makes the rest of the page unreachable.
  const top = [...document.querySelectorAll('[role=dialog], [role=menu]')].at(-1) ?? document
  return [...document.querySelectorAll<HTMLElement>(sel)].map((e, i) => ({ e, i })).filter(({ e }) => top.contains(e) && e.checkVisibility() && !e.closest('[inert]') && e.getBoundingClientRect().width > 0)
    .map(({ e, i }) => ({ i, name: (e.getAttribute('aria-label') || e.innerText).trim().replace(/\s+/g, ' ').slice(0, 60), off: e.matches(':disabled'), here: e.matches('a[aria-current], [aria-pressed=true]') || (e as HTMLAnchorElement).href === location.href }))
}, CONTROLS)

for (const [size, viewport] of [['laptop', LAPTOP], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    test('every visible button and link does something', async ({ page, site }) => {
      test.setTimeout(240_000)
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await signIn(page, site)
      await untilState(page, SECOND, 'needs_you')
      const [first, second] = [await threadOf(page, FIRST), await threadOf(page, SECOND)]
      const file = `${first.path}?file=${(await first.answer()).files[0]!.versionId}`
      // What changes the work is looked at once elsewhere. Here it is refused, so that every screen stays as it is.
      await page.route(/\/api\/(questions\/.*\/answer|tasks\/.*\/stop|sign-out|.*\/posts)$/, r => r.request().method() === 'POST' ? r.abort() : r.continue())

      const account = () => page.locator('[data-account]').click()
      const stop = () => page.getByRole('button', { name: 'Stop', exact: true }).filter({ visible: true }).click()
      const screens: [name: string, path: string, there: string, open?: () => Promise<unknown>][] = [
        ['project', first.project, '[data-entry] [data-file]'], ['projects', size === 'phone' ? '/projects' : first.project, '[data-row]'], ['finished thread', first.path, '[data-finished]'],
        ['thread with a question', second.path, '[data-need]'], ['Needs you', '/needs', '[data-need]'], ['file', file, '[data-markdown]'], ['not found', '/none', '[data-not-found]'],
        ['open step', first.path, '[data-finished]', () => page.locator('[data-kind=tool] > button').filter({ hasText: 'write_file' }).click()],
        ['written answer', '/needs', '[data-need]', () => page.getByLabel('Answer in your own words').fill('Teachers')],
        ['account menu', '/needs', '[data-need]', account],
        ['filter menu', size === 'phone' ? '/projects' : first.project, '[data-row]', () => page.locator('[data-filter]').click()],
        ['stop dialog', second.path, '[data-need]', stop],
      ]
      const dead: string[] = []
      let pressed = 0
      for (const [name, path, there, open] of screens) {
        const enter = async () => {
          await page.goto('about:blank')
          await page.goto(path)
          await page.evaluate(() => { document.documentElement.classList.add('dark'); localStorage.clear(); sessionStorage.clear() })
          await page.locator(there).filter({ visible: true }).first().waitFor()
          await expect(page.locator('[data-loading]')).toHaveCount(0)
          await open?.()
          // Drawn to the end: two looks in a row are the same.
          for (let last = ''; last !== await state(page);) {
            last = await state(page)
            await page.evaluate(() => new Promise(done => setTimeout(done, 100)))
          }
        }
        await enter()
        const list = (await controls(page)).filter(c => !c.off)
        expect(list.length, name).toBeGreaterThan(0)
        for (const c of list) {
          await enter()
          const now = (await controls(page)).find(x => x.i === c.i)
          expect(now?.name, `${name}: the same page again`).toBe(c.name)
          if (now!.here) continue
          const before = await state(page)
          await page.locator(CONTROLS).nth(c.i).click()
          pressed++
          const moved = await expect.poll(() => state(page).catch(() => 'moved'), { timeout: 3000 }).not.toBe(before).then(() => true, () => false)
          if (!moved) dead.push(`${name}: ${c.name}`)
        }
      }
      expect(dead).toEqual([])
      expect(pressed).toBeGreaterThan(40)
    })

    test('the main way works with the keyboard alone, and focus can be seen', async ({ page, site }) => {
      await page.goto('/sign-in')
      await expect(page.getByLabel('Name', { exact: true })).toBeFocused()
      await page.keyboard.type(site.account!.name)
      await page.keyboard.press('Tab')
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

test('changes of state are said aloud, clocks are not', async ({ page, site }) => {
  await signIn(page, site)
  const { project } = await threadOf(page, FIRST)
  await page.goto(project)
  await page.evaluate(() => {
    const w = window as unknown as { heard: string[] }
    w.heard = []
    new MutationObserver(list => { for (const m of list) { const e = (m.target.nodeType === 1 ? m.target as Element : m.target.parentElement)?.closest('[aria-live], [role=status], [role=alert], [role=log]'); if (e) w.heard.push(e.textContent!.trim()) } }).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
  await untilState(page, SECOND, 'needs_you')
  await expect(page.locator('[data-count]')).toBeVisible()
  const heard = await page.evaluate(() => (window as unknown as { heard: string[] }).heard)
  expect(heard.join('\n')).toMatch(/Product Manager needs you|Needs you/)
  expect(heard.filter(t => /\d:\d\d/.test(t))).toEqual([])
})
