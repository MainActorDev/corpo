import type { Store } from '../db/store.ts'

export const WINDOW_MS = 15 * 60_000
export const PER_ADDRESS = 5
export const IN_TOTAL = 20

/**
 * Counts this try as failed before anything is checked, and returns its id; forgive() takes it back when the sign-in
 * works. So many tries at the same moment cannot slip past the limit. With no try left it returns the seconds to wait.
 * It guards signing in only: a session that exists never comes here.
 */
export function takeTry(store: Store, address: string): { id: number } | { waitSeconds: number } {
  return store.write(() => {
    const now = store.now()
    store.run('delete from sign_in_failure where at<=?', now - WINDOW_MS)
    // The try that must grow old before there is room again. With fewer tries than the limit there is none.
    const blocking = (limit: number, where: string, ...args: string[]) =>
      store.get<{ at: number }>(`select at from sign_in_failure ${where} order by at desc limit 1 offset ${limit - 1}`, ...args)?.at ?? 0
    const at = Math.max(blocking(PER_ADDRESS, 'where address=?', address), blocking(IN_TOTAL, ''))
    if (at) return { waitSeconds: Math.max(1, Math.ceil((at + WINDOW_MS - now) / 1000)) }
    return store.get<{ id: number }>('insert into sign_in_failure(address,at) values(?,?) returning id', address, now)!
  })
}

/** Only inside write(). */
export function forgive(store: Store, id: number): void {
  store.run('delete from sign_in_failure where id=?', id)
}
