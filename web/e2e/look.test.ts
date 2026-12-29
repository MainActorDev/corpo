// Measured on every screen and state, in both sizes and both themes. The rules are those of sketches/003-technical/src/check.
import type { Page } from '@playwright/test'
import { FIRST, LAPTOP, PHONE, SECOND, expect, onNextPost, signIn, test, threadOf, untilState } from './support/test.ts'

const measure = (page: Page) => page.evaluate(() => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  /** Any colour as red, green, blue and opacity. Half-clear colours are painted on white and on black to find their parts. */
  const paint = (c: string, on: string) => { cv.globalCompositeOperation = 'copy'; cv.fillStyle = on; cv.fillRect(0, 0, 1, 1); cv.globalCompositeOperation = 'source-over'; cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data].slice(0, 3) }
  const rgba = (c: string) => { const [w, b] = [paint(c, '#fff'), paint(c, '#000')]; const a = 1 - (w[0]! - b[0]!) / 255; return a < 0.004 ? [0, 0, 0, 0] : [...b.map(v => v / a), a] }
  const over = (t: number[], b: number[]) => [0, 1, 2].map(i => t[i]! * t[3]! + b[i]! * (1 - t[3]!))
  const lum = (c: number[]) => { const [r, g, b] = c.map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
  const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x! + 0.05) / (y! + 0.05) }
  const name = (e: Element) => `${(e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 40)}`
  const seen = [...document.querySelectorAll<HTMLElement>('body *')].filter(e => e.checkVisibility({ opacityProperty: true }) && !e.closest('[inert], .sr-only, svg, script, style'))
  const texts = seen.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && (n as Text).data.trim()) || (e.matches('input, textarea') && (e as HTMLInputElement).placeholder))
  const phone = innerWidth < 500

  const small = !phone ? [] : [...document.querySelectorAll<HTMLElement>('button, a, input, textarea, [role=menuitem], [role=button]')].filter(e => e.checkVisibility() && !e.closest('[inert], [aria-hidden=true]'))
    .map(e => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width && (r.height < 43.5 || r.width < 43.5)).map(({ e, r }) => `${name(e)} ${Math.round(r.width)}x${Math.round(r.height)}`)
  /** Past the right edge and not inside a box that scrolls. */
  const off = seen.filter(e => { const r = e.getBoundingClientRect(); if (!r.width || r.right <= innerWidth + 1) return false; for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return false; return true }).map(name)

  let lowest = 99
  const pale: string[] = []
  for (const e of texts) {
    if (e.matches(':disabled') || e.closest(':disabled')) continue
    const chain: Element[] = []
    for (let x: Element | null = e; x; x = x.parentElement) chain.push(x)
    let bg = [255, 255, 255]
    let alpha = 1
    for (const x of chain.reverse()) { const s = getComputedStyle(x); bg = over(rgba(s.backgroundColor), bg); alpha *= Number(s.opacity) }
    const empty = e.matches('input, textarea') && !(e as HTMLInputElement).value
    const fg = rgba(getComputedStyle(e, empty ? '::placeholder' : null).color)
    const c = ratio(over([...fg.slice(0, 3), fg[3]! * alpha], bg), bg)
    lowest = Math.min(lowest, c)
    if (c < 4.5) pale.push(`${c.toFixed(2)} ${name(e)}`)
  }
  return {
    texts: texts.length, lowest,
    wrong: { sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth), off, tiny: texts.filter(e => Number.parseFloat(getComputedStyle(e).fontSize) < 12).map(name), small, pale },
  }
})
const NONE = { sideways: 0, off: [], tiny: [], small: [], pale: [] }

async function look(page: Page, what: string): Promise<void> {
  for (const theme of ['dark', 'light']) {
    await page.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark')
    // Colours move for a moment after the change, and a part can start when the part around it is done.
    await page.waitForFunction(() => !document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity))
    const m = await measure(page)
    expect(m.texts, what).toBeGreaterThan(2)
    expect.soft(m.wrong, `${what}, ${theme}, lowest contrast ${m.lowest.toFixed(2)}`).toEqual(NONE)
  }
}

for (const [size, viewport] of [['laptop', LAPTOP], ['tablet', { width: 768, height: 1024 }], ['phone', PHONE]] as const) {
  test.describe(size, () => {
    test.use({ viewport })
    test('every screen of the demo', async ({ page, site }) => {
      test.setTimeout(120_000)
      await page.goto('/sign-in')
      await look(page, 'sign-in')
      await page.getByRole('button', { name: 'Continue' }).click()
      await expect(page.locator('[role=alert]')).toHaveText(/name/)
      await look(page, 'sign-in, problem')
      await page.getByLabel('Name', { exact: true }).fill('x')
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
