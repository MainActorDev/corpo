// Presses every button and link that can be seen on a screen, and tells which ones did nothing.
import { expect, type Page } from '@playwright/test'

const CONTROLS = 'button, a[href], [role=menuitem], [role=button]'
export type Screen = [name: string, path: string, there: string, open?: () => Promise<unknown>]

/** What the page looks like, with the place of the focus left out: that moves on every click. */
const state = (page: Page) => page.evaluate(() => {
  const copy = document.body.cloneNode(true) as HTMLElement
  for (const e of copy.querySelectorAll('[data-said]')) e.remove()
  const scrolled = [...document.querySelectorAll('[data-scroll]')].map(e => Math.round(e.scrollTop)).join()
  const typed = [...document.querySelectorAll<HTMLInputElement>('input, textarea')].map(e => e.value).join()
  return `${location.href}\n${document.documentElement.className}\n${scrolled}\n${typed}\n${copy.innerHTML}`
})
const controls = (page: Page) => page.evaluate(sel => {
  // An open dialog or menu makes the rest of the page unreachable.
  const top = [...document.querySelectorAll('[role=dialog], [role=menu]')].at(-1) ?? document
  return [...document.querySelectorAll<HTMLElement>(sel)].map((e, i) => ({ e, i })).filter(({ e }) => top.contains(e) && e.checkVisibility() && !e.closest('[inert]') && e.getBoundingClientRect().width > 0)
    .map(({ e, i }) => ({ i, name: (e.getAttribute('aria-label') || e.innerText).trim().replace(/\s+/g, ' ').slice(0, 60), menu: !!e.closest('nav[aria-label=Main], nav[aria-label=Settings]'), off: e.matches(':disabled, [aria-disabled=true]'), here: e.matches('a[aria-current], [aria-pressed=true], [aria-checked=true][role=radio]') || (e as HTMLAnchorElement).href === location.href }))
}, CONTROLS)

export async function pressAll(page: Page, screens: readonly Screen[], menusOnce = false): Promise<{ dead: string[]; pressed: number }> {
  const dead: string[] = []
  let pressed = 0
  let opened = 0
  /** The rail and the list of settings are the same on every page. */
  const known = new Set<string>()
  page.context().on('page', p => { opened++; void p.close() })
  for (const [name, path, there, open] of screens) {
    const enter = async () => {
      // Before the page is loaded, because an open form comes back as soon as it is.
      await page.evaluate(() => sessionStorage.clear()).catch(() => {})
      await page.goto('about:blank')
      await page.goto(path)
      await page.evaluate(() => { document.documentElement.className = 'dark'; localStorage.clear(); sessionStorage.clear() })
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
      if (menusOnce && c.menu && known.has(c.name)) continue
      await enter()
      const now = (await controls(page)).find(x => x.i === c.i)
      expect(now?.name, `${name}: the same page again`).toBe(c.name)
      if (now!.here) continue
      if (now!.menu) known.add(c.name)
      const before = await state(page)
      const tabs = opened
      await page.locator(CONTROLS).nth(c.i).click()
      pressed++
      const moved = await expect.poll(async () => opened > tabs ? 'a new tab' : state(page).catch(() => 'moved'), { timeout: 3000 }).not.toBe(before).then(() => true, () => false)
      if (!moved) dead.push(`${name}: ${c.name}`)
    }
  }
  return { dead, pressed }
}
