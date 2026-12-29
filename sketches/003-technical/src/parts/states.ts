import type { Status } from '../state'

/** Every state a thread, a run, a file or a connection can be in. StatusLabel draws them all. */
export type State = Status | 'free' | 'failed' | 'review' | 'approved' | 'changes' | 'ok' | 'off'
