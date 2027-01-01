// Who is signed in, and what happens when that ends.
import { reactive } from 'vue'
import type { Me, SignInAnswer, SignInRequest } from '../../../server/src/api-types.ts'
import { get, post, whenSignedOut } from './api.ts'
import { startLive, stopLive } from './live.ts'
import { forgetUnsaved } from './plugin-changes.ts'
import { forgetTyped } from './sending.ts'

export const session = reactive({ known: false, signedIn: false, hasAccount: true, name: '' })
let leave = (): void => {}
/** What to do when the session ends while a page is open. */
export const whenOver = (then: () => void): void => { leave = then }

function over(): void {
  if (!session.signedIn) return
  session.signedIn = false
  stopLive()
  leave()
}
whenSignedOut(over)

export async function askWho(): Promise<void> {
  const me = await get<Me>('/api/me')
  session.known = true
  session.signedIn = me.signedIn
  if (me.signedIn) {
    if (session.name !== me.name) forgetUnsaved()
    session.name = me.name
    startLive(me.asOf, over)
  } else session.hasAccount = me.hasAccount
}

export async function signIn(typed: SignInRequest): Promise<void> {
  await post<SignInAnswer>('/api/sign-in', typed)
  await askWho()
}

export async function signOut(): Promise<void> {
  await post('/api/sign-out')
  session.signedIn = false
  forgetTyped()
  forgetUnsaved()
  stopLive()
}

/** Where to go after signing in. The address comes from outside, so only a page of this app is taken. */
export function returnTo(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.startsWith('/')) return '/'
  try {
    const url = new URL(raw, location.origin)
    return url.origin === location.origin && !url.pathname.startsWith('/sign-in') ? url.pathname + url.search : '/'
  } catch { return '/' }
}
