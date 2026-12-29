// Every model that Corpo knows, with its price. A model that is not in this table is never called.
import type { Price } from '../engine/limits.ts'

export type Effort = 'low' | 'high'

export interface KnownModel {
  id: string
  name: string
  provider: string
  /** Pay as you go. The key of a subscription plan does not belong here: its terms forbid this use. */
  baseUrl: string
  /** The name of the stored key. */
  key: 'zai'
  /** In micro-dollars for a million tokens. */
  price: Price
  contextTokens: number
  maxOutputTokens: number
}

export const DEFAULT_MODEL = 'glm-5.4'

export const MODELS: readonly KnownModel[] = [{
  id: DEFAULT_MODEL, name: 'GLM-5.4', provider: 'z.ai', baseUrl: 'https://api.z.ai/api/paas/v4', key: 'zai',
  price: { input: 1_400_000, cachedInput: 260_000, output: 4_400_000 },
  contextTokens: 1_000_000, maxOutputTokens: 131_072,
}]

export const modelOf = (id: string): KnownModel | undefined => MODELS.find(m => m.id === id)
export const priceOf = (id: string): Price | undefined => modelOf(id)?.price
