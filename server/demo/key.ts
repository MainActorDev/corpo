// The demo needs no key and calls no service. An invented one is saved, so that the pages do not ask for a real key.
import { openAccountVault } from '../src/accounts/account.ts'
import type { Engine } from '../src/engine/engine.ts'
import { openKeys } from '../src/keys.ts'

export function saveDemoKey(engine: Engine, keyFile: string): void {
  const keys = openKeys(engine.store, openAccountVault(engine.store, keyFile))
  if (!keys.has('zai')) engine.store.write(() => keys.save('zai', 'demo-needs-no-key'))
}

/** From now on no request leaves this program, also not the test of a key that somebody types into the demo. */
export function stayHere(): void {
  globalThis.fetch = () => Promise.reject(new TypeError('The demo calls no service.'))
}
