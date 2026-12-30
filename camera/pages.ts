// What the app and the camera agree on. Both use this file, and nothing else is shared.
export type View = 'laptop' | 'phone'
/** `least` is the height of the screen: a short page still fills it. */
export const VIEWS: Record<View, { width: number; least: number }> = { laptop: { width: 1440, least: 900 }, phone: { width: 390, least: 844 } }
/** Nothing below this is in the picture. */
export const TALLEST = 2400
/** The longest side of a picture. */
export const LONGEST = 1568
/** What one page may take, with both pictures. */
export const PAGE_MS = 20_000
/** How often the camera says that it runs. */
export const ALIVE_MS = 2000

/** The scale and the size in whole pixels of the picture of a page that is this tall. */
export function pictureOf(view: View, pageHeight: number): { scale: number; pageHeight: number; width: number; height: number } {
  const { width, least } = VIEWS[view]
  const tall = Math.min(TALLEST, Math.max(least, Math.ceil(pageHeight)))
  const scale = Math.min(1, LONGEST / Math.max(width, tall))
  return { scale, pageHeight: tall, width: Math.round(width * scale), height: Math.round(tall * scale) }
}

/** What the camera writes last, when it is done with one page. The heights are those of the page, before the scale. */
export type Report = { ok: true; heights: Record<View, number> } | { ok: false; why: 'slow' | 'broken' }
