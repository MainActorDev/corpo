// Providers and models for tests, as the owner would enter them.
import type { Provider } from '@mainactordev/steward'
import type { ModelFields, ProviderFields } from '../../src/api-types.ts'
import type { Price } from '../../src/engine/limits.ts'
import type { ModelInUse } from '../../src/models/connect.ts'
import { PRICE } from './model.ts'

/** What stands in for a saved model where only the engine is tested. */
export const fixed = (provider: Provider, price: Price | null = PRICE): ModelInUse => ({
  id: null, model: 'stand-in', who: 'The model service', price, maxOutputTokens: 1_000_000, contextTokens: 2_000_000, rev: '', images: null, hiddenTokens: 0, provider,
  fields: max => ({ max_tokens: max }),
})
export const NO_MODEL = { none: 'No AI model is set up on this server yet.' }

export const ZAI_ADDRESS = 'https://api.z.ai/api/paas/v4'
export const ZAI: ProviderFields = { name: 'z.ai', format: 'openai', address: ZAI_ADDRESS, keyHeader: 'bearer' }
export const GLM: ModelFields = {
  model: 'glm-5.4', name: 'GLM-5.4', contextTokens: 1_000_000, maxOutputTokens: 131_072, price: { input: 1_400_000, cachedInput: 260_000, cacheWrite: null, output: 4_400_000 },
  effort: 'high', extra: '{"thinking":{"type":"enabled","clear_thinking":true}}', promptCache: false,
}
/** A model of some other service, without anything special. */
export const PLAIN: ModelFields = { model: 'plain-1', name: 'Plain 1', contextTokens: 200_000, maxOutputTokens: 32_000, price: { input: 2_000_000, cachedInput: 100_000, cacheWrite: null, output: 10_000_000 }, effort: null, extra: '{}', promptCache: false }
export const CLAUDE: ModelFields = { ...PLAIN, model: 'claude-test', name: 'Claude Test', contextTokens: 1_000_000, maxOutputTokens: 128_000, price: { input: 2_000_000, cachedInput: 100_000, cacheWrite: 2_500_000, output: 10_000_000 }, promptCache: true }
export const anthropicAt = (address: string, keyHeader: ProviderFields['keyHeader'] = 'x-api-key'): ProviderFields => ({ name: 'Claude House', format: 'anthropic', address, keyHeader })
export const openaiAt = (address: string, name = 'Model House'): ProviderFields => ({ name, format: 'openai', address, keyHeader: 'bearer' })
