import type { Store } from '../db/store.ts'
import type { Vault } from '../secrets.ts'
import { getAccount, useCode } from './account.ts'
import { verifyPassword } from './passwords.ts'
import { createSession, type Session } from './sessions.ts'
import { forgive, takeTry } from './throttle.ts'

export type SignInResult =
  | { ok: true; name: string; token: string; session: Session }
  | { ok: false; why: 'no_account' }
  | { ok: false; why: 'too_many'; waitSeconds: number }
  | { ok: false; why: 'wrong' }

export async function signIn(store: Store, vault: Vault, from: { address: string; userAgent: string | undefined }, typed: { password: string; code: string }): Promise<SignInResult> {
  const account = getAccount(store)
  if (!account) return { ok: false, why: 'no_account' }
  const attempt = takeTry(store, from.address)
  if ('waitSeconds' in attempt) return { ok: false, why: 'too_many', waitSeconds: attempt.waitSeconds }
  if (!await verifyPassword(typed.password, account.password_hash)) return { ok: false, why: 'wrong' }
  return store.write((): SignInResult => {
    if (!useCode(store, vault, typed.code)) return { ok: false, why: 'wrong' }
    forgive(store, attempt.id)
    return { ok: true, name: account.name, ...createSession(store, from.userAgent) }
  })
}
