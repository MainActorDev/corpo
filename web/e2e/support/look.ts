// Measured on every screen and state, in both sizes and both themes. The rules are those of sketches/003-technical/src/check.
import { expect, type Page } from '@playwright/test'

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

  const small = !phone ? [] : [...document.querySelectorAll<HTMLElement>('button, a, input, textarea, select, [role=menuitem], [role=button]')].filter(e => e.checkVisibility() && !e.closest('[inert], [aria-hidden=true]'))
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

export async function look(page: Page, what: string): Promise<void> {
  for (const theme of ['dark', 'light']) {
    await page.evaluate(d => document.documentElement.classList.toggle('dark', d), theme === 'dark')
    // Colours move for a moment after the change, and a part can start when the part around it is done.
    await page.waitForFunction(() => !document.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity))
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${what.replace(/\W+/g, '-')}-${page.viewportSize()!.width}-${theme}.png` })
    const m = await measure(page)
    expect(m.texts, what).toBeGreaterThan(2)
    expect.soft(m.wrong, `${what}, ${theme}, lowest contrast ${m.lowest.toFixed(2)}`).toEqual(NONE)
  }
}
