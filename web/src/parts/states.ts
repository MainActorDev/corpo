/** Every state a thread or a connection can be in. StatusLabel draws them all. */
export type Status = 'working' | 'needs' | 'halted' | 'waiting' | 'queued' | 'done'
export type State = Status | 'ok' | 'off'
export const words: Record<State, string> = {
  working: 'Working', needs: 'Needs you', halted: 'Stopped by you', waiting: 'Waiting its turn', queued: 'Starts next', done: 'Done', ok: 'Connected', off: 'Disconnected',
}
