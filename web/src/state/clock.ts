// The server's clock, as far as its answers tell. The clock of this device can be wrong by minutes.
import { shallowRef } from 'vue'

let low = -Infinity
let high = Infinity

/** The Date header holds whole seconds, so each answer gives a range for the offset. Together the ranges narrow it down. */
export function heardFrom(date: string | null, sentAt: number, gotAt: number): void {
  const at = date ? Date.parse(date) : NaN
  if (Number.isNaN(at)) return
  const [from, to] = [at - gotAt, at + 1000 - sentAt]
  low = Math.max(low, from)
  high = Math.min(high, to)
  // One of the two clocks was set: only the newest answer counts.
  if (low > high) [low, high] = [from, to]
}

export const serverNow = (): number => Date.now() + (Number.isFinite(low) ? (low + high) / 2 : 0)

/** Moves on twice a second while the connection stands. See live.ts. */
export const now = shallowRef(Date.now())
let timer: ReturnType<typeof setInterval> | undefined
export function runClock(on: boolean): void {
  clearInterval(timer)
  timer = undefined
  if (!on) return
  now.value = serverNow()
  timer = setInterval(() => { now.value = serverNow() }, 500)
}
