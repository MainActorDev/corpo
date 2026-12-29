// The keys of outside services. They are sealed in the database, and nothing here ever gives one to the owner's browser or a log.
import type { KeyInfo, KeyName, KeyTestResult } from './api-types.ts'
import type { Store } from './db/store.ts'
import { OwnerError } from './engine/errors.ts'
import type { Vault } from './secrets.ts'

export const KEY_NAMES = ['zai', 'tavily'] as const satisfies readonly KeyName[]

const USED_FOR: Record<KeyName, string> = { zai: 'The model GLM-5.4, for every agent', tavily: 'The plugin Web search, only when Tavily is its search service' }
const TEST_NOTE: Record<KeyName, string> = {
  zai: 'Asks z.ai for its list of models. It costs nothing, and does not show whether the account has credit.',
  tavily: 'Asks Tavily how many credits are used. It costs no credit.',
}
const TEST_MS = 15_000

interface SecretRow { name: KeyName; sealed: string; added_at: number; last_used_at: number | null; tested_at: number | null; test_result: KeyTestResult | null }

export interface TestAddresses { zai: string; tavily: string }
export const TEST_ADDRESSES: TestAddresses = { zai: 'https://api.z.ai/api/paas/v4/models', tavily: 'https://api.tavily.com/usage' }

/** The purpose of the vault for one key: a key saved under one name does not open under another. */
export const purposeOf = (name: string) => `secret.${name}`

export type Keys = ReturnType<typeof openKeys>

export function openKeys(store: Store, vault: Vault, addresses: TestAddresses = TEST_ADDRESSES) {
  const row = (name: KeyName) => store.get<SecretRow>('select * from secret where name=?', name)

  /** The status alone decides. What the service writes is neither read nor passed on. */
  async function ask(name: KeyName, key: string): Promise<KeyTestResult> {
    try {
      const res = await fetch(addresses[name], { headers: { authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(TEST_MS) })
      await res.body?.cancel()
      return res.ok ? 'works' : res.status === 401 || res.status === 403 ? 'refused' : 'unclear'
    } catch { return 'unreachable' }
  }

  return {
    /** The key, for the call that needs it now. Undefined when none is saved. */
    use(name: KeyName): string | undefined {
      const saved = row(name)
      if (!saved) return undefined
      const key = vault.open(purposeOf(name), saved.sealed).toString('utf8')
      store.write(() => store.run('update secret set last_used_at=? where name=?', store.now(), name))
      return key
    },

    has: (name: KeyName): boolean => row(name) !== undefined,

    list: (): KeyInfo[] => KEY_NAMES.map(name => {
      const r = row(name)
      return {
        name, usedFor: USED_FOR[name], testNote: TEST_NOTE[name], saved: r !== undefined,
        addedAt: r?.added_at ?? null, lastUsedAt: r?.last_used_at ?? null,
        lastTest: r?.tested_at && r.test_result ? { at: r.tested_at, result: r.test_result } : null,
      }
    }),

    /** Only inside write(). A new key replaces the old one, with its test. */
    save(name: KeyName, key: string): void {
      store.run(`insert into secret(name,sealed,added_at) values(?,?,?)
        on conflict(name) do update set sealed=excluded.sealed, added_at=excluded.added_at, last_used_at=null, tested_at=null, test_result=null`,
        name, vault.seal(purposeOf(name), Buffer.from(key, 'utf8')), store.now())
      store.event('key.saved', {}, { name })
    },

    /** Only inside write(). */
    remove(name: KeyName): boolean {
      const removed = store.run('delete from secret where name=?', name) > 0
      if (removed) store.event('key.removed', {}, { name })
      return removed
    },

    /** Asks the service. Returns how to save the result; that counts only while the same key is still there. */
    async test(name: KeyName): Promise<() => { result: KeyTestResult }> {
      const saved = row(name)
      if (!saved) throw new OwnerError('not_found', 'There is no saved key with this name.')
      const result = await ask(name, vault.open(purposeOf(name), saved.sealed).toString('utf8'))
      return () => {
        if (store.run('update secret set tested_at=?, test_result=? where name=? and sealed=?', store.now(), result, name, saved.sealed)) store.event('key.tested', {}, { name, result })
        return { result }
      }
    },
  }
}

/** True when every saved key opens with this master key. */
export const keysOpen = (store: Store, vault: Vault): boolean => store.all<SecretRow>('select * from secret').every(s => {
  try { return vault.open(purposeOf(s.name), s.sealed).length > 0 } catch { return false }
})
export const hasKeys = (store: Store): boolean => store.get('select 1 from secret') !== undefined
