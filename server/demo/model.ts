// The demo needs no key and calls no service. An invented provider is saved, so that the pages do not ask for a real one.
import type { Price } from '../src/engine/limits.ts'
import type { Engine } from '../src/engine/engine.ts'
import type { Models } from '../src/models/store.ts'
import { DEMO_BACKUP, DEMO_BACKUP_PRICE, DEMO_MODEL, DEMO_PRICE } from './provider.ts'

/** Nothing listens at this address, and the demo never asks it. */
export function saveDemoModel(engine: Engine, models: Models, model = DEMO_MODEL, price: Price = DEMO_PRICE): void {
  if (models.defaultId() !== null) return
  engine.store.write(() => models.addProvider({ name: 'Demo', format: 'openai', address: 'http://localhost:9/v1', keyHeader: 'bearer' }, '', {
    model, name: 'Demo script', contextTokens: 1_000_000, maxOutputTokens: 100_000, price: { ...price, cacheWrite: null }, effort: null, extra: '{}', promptCache: false,
  }))
}

/** A second provider with other prices, as the backup for everyone. The first model never fails by itself, so nothing uses it. */
export function saveDemoBackup(engine: Engine, models: Models): void {
  if (models.defaultId() !== null) return
  saveDemoModel(engine, models)
  engine.store.write(() => {
    const { modelId } = models.addProvider({ name: 'Demo reserve', format: 'anthropic', address: 'http://localhost:9', keyHeader: 'x-api-key' }, '', {
      model: DEMO_BACKUP, name: 'Demo backup', contextTokens: 200_000, maxOutputTokens: 50_000, price: { ...DEMO_BACKUP_PRICE, cacheWrite: null }, effort: null, extra: '{}', promptCache: false,
    })
    models.chooseBackup(null, modelId!)
  })
}

/** From now on no request leaves this program, also not the test of a model that somebody types into the demo. */
export function stayHere(): void {
  globalThis.fetch = () => Promise.reject(new TypeError('The demo calls no service.'))
}
