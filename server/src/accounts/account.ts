import { randomBytes } from 'node:crypto'
import type { Store } from '../db/store.ts'
import { hasKeys, keysOpen } from '../keys.ts'
import { Refusal } from '../refusal.ts'
import { openVault, type Vault } from '../secrets.ts'
import { cleanCode, isBackupCode, matchCode, newBackupCode, sha256 } from './codes.ts'
import { hashPassword } from './passwords.ts'

const PURPOSE = 'account.authenticator'
const BACKUP_CODES = 10
/** The id of the one person there is. */
export const OWNER = 'owner'

export interface Account { name: string; password_hash: string; totp_key: string; last_step: number }

export const getAccount = (store: Store): Account | undefined => store.get<Account>('select * from account')

/** Opens the master key and proves that it belongs to the saved account. Refuses with a plain message when it does not. */
export function openAccountVault(store: Store, keyFile: string): Vault {
  const account = getAccount(store)
  const vault = openVault(keyFile, account === undefined && !hasKeys(store))
  if (account) {
    try { vault.open(PURPOSE, account.totp_key) } catch {
      throw new Refusal(`The master key does not belong to this account: ${keyFile}. Put your copy of the right file back.`)
    }
  }
  if (!keysOpen(store, vault)) throw new Refusal(`The master key does not belong to the saved keys: ${keyFile}. Put your copy of the right file back.`)
  return vault
}

export const newAuthenticatorKey = (): Buffer => randomBytes(20)

/**
 * Saves the one account, or replaces its name, password, authenticator and backup codes and ends every session.
 * `usedStep` belongs to the code that proved the authenticator works; that code cannot be used again. Returns the backup codes.
 */
export async function saveAccount(store: Store, vault: Vault, a: { name: string; password: string; key: Buffer; usedStep: number }): Promise<string[]> {
  const hash = await hashPassword(a.password)
  const codes = Array.from({ length: BACKUP_CODES }, newBackupCode)
  store.write(() => {
    const now = store.now()
    store.run(
      `insert into account(id,name,password_hash,totp_key,last_step,created_at,updated_at) values(1,?,?,?,?,?,?)
       on conflict(id) do update set name=excluded.name, password_hash=excluded.password_hash, totp_key=excluded.totp_key,
         last_step=excluded.last_step, updated_at=excluded.updated_at`,
      a.name, hash, vault.seal(PURPOSE, a.key), a.usedStep, now, now)
    store.run(`insert into person(id,name,role,created_at) values(?,?,'owner',?) on conflict(id) do update set name=excluded.name`, OWNER, a.name, now)
    store.run('delete from backup_code')
    for (const code of codes) store.run('insert into backup_code(hash) values(?)', sha256(cleanCode(code)))
    store.run('delete from session')
    store.run('delete from sign_in_failure')
  })
  return codes
}

/** Uses up an authenticator code or a backup code; only inside write(). Returns false when it is wrong or was used before. */
export function useCode(store: Store, vault: Vault, typed: string): boolean {
  const account = getAccount(store)
  if (!account) return false
  const code = cleanCode(typed)
  if (isBackupCode(code)) return store.run('update backup_code set used_at=? where hash=? and used_at is null', store.now(), sha256(code)) === 1
  const step = matchCode(vault.open(PURPOSE, account.totp_key), code, store.now(), account.last_step)
  if (step === undefined) return false
  store.run('update account set last_step=?', step)
  return true
}

export const backupCodesLeft = (store: Store): number => store.get<{ n: number }>('select count(*) n from backup_code where used_at is null')!.n
