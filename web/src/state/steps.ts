// Where each step stands in the time that was worked. Waiting for the owner is not work and takes no room.
import type { Step } from '../../../server/src/api-types.ts'

export interface Placed {
  step: Step
  /** Worked milliseconds before this step. */
  at: number
  /** What it took. Null while it runs, and when nobody knows its end. */
  ms: number | null
}

const works = (s: Step): boolean => s.kind === 'model' || s.kind === 'tool'

export function placed(steps: readonly Step[]): Placed[] {
  let at = 0
  return steps.map(step => {
    const ms = step.state === 'running' || step.endedAt === null ? null : Math.max(0, step.endedAt - step.startedAt)
    const p = { step, at, ms }
    if (works(step)) at += ms ?? 0
    return p
  })
}

export const isCall = (s: Step): boolean => s.kind === 'tool'
/** The last thing the agent said, for example when it hands in. */
export const lastWords = (steps: readonly Step[]): string => steps.findLast(s => s.kind === 'model' && s.detail.result)?.detail.result ?? ''
