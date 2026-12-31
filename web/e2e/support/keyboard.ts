// Goes over a page with the Tab key alone.
import type { Page } from '@playwright/test'

/** `tabTo` presses Tab until this is reached. Every stop on the way that cannot be seen is written into `hidden`. */
export function keyboard(page: Page, most = 60) {
  const hidden: string[] = []
  const tabTo = async (name: string) => {
    for (let i = 0; i < most; i++) {
      await page.keyboard.press('Tab')
      await page.waitForFunction(() => document.getAnimations().every(a => a.effect?.getComputedTiming().iterations === Infinity || a.playState !== 'running'))
      const at = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement
        const label = e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent
        const ring = e === document.body || [e, e.parentElement!, ...e.querySelectorAll('span')].some(x => { const s = getComputedStyle(x); return s.outlineStyle !== 'none' || s.boxShadow.replace(/rgba\(0, 0, 0, 0\)[^,]*(, )?/g, '').trim() !== '' && s.boxShadow !== 'none' })
        return { name: (e.getAttribute('aria-label') || label || e.innerText || e.tagName).trim().replace(/\s+/g, ' '), ring }
      })
      if (!at.ring) hidden.push(at.name)
      if (at.name === name) return
    }
    throw new Error(`Tab never came to ${name}`)
  }
  return { hidden, tabTo }
}
