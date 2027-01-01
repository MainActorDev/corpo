// Keeps the keyboard with Corpo while the page of a plugin is open. Such a page can take the focus by itself, and neither "inert"
// nor a rule of the browser stops it once the owner has clicked in it. So it is given back, and the third time ends the page.
import { onBeforeUnmount, ref } from 'vue'

const MOST = 3
/** A browser counts a click or a key as fresh for 5 seconds. */
const FRESH_MS = 5500
/** The sign of a click inside of the frame can come a moment after the focus. */
const PATIENCE_MS = 200

export function useFocusGuard(frameNow: () => HTMLIFrameElement | null, home: () => HTMLElement | null, caught: () => void) {
  let last: HTMLElement | null = null
  let tabAt = -Infinity
  /** The last click or key that Corpo itself got. */
  let ownAt = -Infinity
  let thefts = 0
  let allowed = false
  const touch = matchMedia('(hover: none)')
  /** The browser does not match ":focus" on a frame while something inside of it has the focus. */
  const isInside = ref(false)

  /** Only a click or a key of the owner makes an activation, also inside of the frame. One that Corpo did not see was there. */
  const wasClicked = (frame: HTMLElement): boolean =>
    navigator.userActivation?.isActive !== false && (frame.matches(':hover') || touch.matches || performance.now() - ownAt > FRESH_MS)

  async function onBlur(): Promise<void> {
    // The browser says who has the focus only after this event.
    await new Promise(done => setTimeout(done))
    const frame = frameNow()
    const mine = () => frame !== null && frame === frameNow() && document.activeElement === frame
    isInside.value = mine()
    if (!frame || !mine()) return
    if (allowed || performance.now() - tabAt < 500) { allowed = false; return }
    for (const end = performance.now() + PATIENCE_MS; performance.now() < end;) {
      if (wasClicked(frame)) return
      await new Promise(done => setTimeout(done, 20))
      if (!mine()) return
    }
    thefts++
    const back = last?.isConnected ? last : home()
    back?.focus({ preventScroll: true })
    if (thefts >= MOST) caught()
  }
  const onFocus = (e: FocusEvent): void => { isInside.value = e.target === frameNow(); if (e.target instanceof HTMLElement && !(e.target instanceof HTMLIFrameElement)) last = e.target }
  const onOwn = (e: Event): void => {
    ownAt = performance.now()
    if (e instanceof KeyboardEvent && e.key === 'Tab') tabAt = ownAt
  }
  const blur = (): void => void onBlur()
  window.addEventListener('blur', blur)
  document.addEventListener('focusin', onFocus)
  document.addEventListener('keydown', onOwn, true)
  document.addEventListener('pointerdown', onOwn, true)
  onBeforeUnmount(() => {
    window.removeEventListener('blur', blur)
    document.removeEventListener('focusin', onFocus)
    document.removeEventListener('keydown', onOwn, true)
    document.removeEventListener('pointerdown', onOwn, true)
  })
  return {
    /** For a page that is opened anew. */
    restart: (): void => { thefts = 0; isInside.value = false },
    isInside,
    /** The owner left the page with a key that only the page got. From now on it must not take the focus back. */
    leave: (): void => { ownAt = performance.now() },
    /** Corpo itself puts the focus into the page now. */
    allow: (): void => { allowed = true },
  }
}
