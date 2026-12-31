// AI providers and models in words: the ready-made choices, what a test says, and the form between text and numbers.
import type { Effort, KeyHeader, Measured, ModelFields, ModelInfo, ModelsAnswer, ModelTestResult, ProviderFormat, SwitchReason } from '../../../server/src/api-types.ts'
import type { State } from '../parts/states.ts'
import { dollars, grouped, microsOf } from './format.ts'

export const formats: Record<ProviderFormat, string> = { openai: 'OpenAI format', anthropic: 'Anthropic format' }
export const efforts: readonly Effort[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** Why it is not known, or not true, that a model reads pictures. */
export function pictureSays(m: ModelInfo, who: string): string {
  const t = m.pictureTest
  if (!t || m.readsPictures === 'yes') return ''
  const code = t.status ? ` (code ${t.status})` : ''
  const said = t.said ? `: "${t.said}"` : '.'
  if (t.kind === 'refused') return m.readsPictures === 'no' ? `${who} refused a picture${code}${said}` : `${who} refused the question with the picture and also without it${code}${said}`
  if (t.kind === 'answered') return `It was shown yellow, blue and red stripes, and answered${said}`
  return t.said || code ? `The last test with a picture failed${code}${said}` : 'The last test with a picture got no whole answer.'
}

/** Nobody can think: no model is chosen, or the key of the chosen one was removed and no backup goes on. */
export function noModel(d: ModelsAnswer): boolean {
  const works = (id: string | null) => {
    const m = d.models.find(x => x.id === id)
    return !!m && d.providers.find(p => p.id === m.providerId)?.key !== 'removed'
  }
  return !works(d.defaultModel) && !(d.defaultModel && works(d.defaultBackup))
}

/** The fields of a model as text. `priced` is empty until the owner says whether there is a price. */
export interface Draft {
  model: string, name: string, context: string, output: string
  priced: '' | 'yes' | 'no', priceIn: string, priceCached: string, priceWrite: string, priceOut: string
  effort: Effort | '', extra: string, promptCache: boolean
}
export const emptyDraft = (): Draft => ({ model: '', name: '', context: '', output: '', priced: '', priceIn: '', priceCached: '', priceWrite: '', priceOut: '', effort: '', extra: '', promptCache: false })
export function draftOf(m: ModelInfo): Draft {
  const p = m.price
  return {
    model: m.model, name: m.name, context: grouped(m.contextTokens), output: grouped(m.maxOutputTokens), priced: p ? 'yes' : 'no',
    priceIn: p ? dollars(p.input) : '', priceCached: p ? dollars(p.cachedInput) : '', priceWrite: p && p.cacheWrite !== null ? dollars(p.cacheWrite) : '', priceOut: p ? dollars(p.output) : '',
    effort: m.effort ?? '', extra: m.extra === '{}' ? '' : m.extra, promptCache: m.promptCache,
  }
}
/** What the server gets, or in plain words what is missing. */
export function fieldsOf(d: Draft): ModelFields | string {
  const whole = (text: string) => /^(\d+|\d{1,3}(,\d{3})+)$/.test(text.trim()) ? Number(text.replaceAll(',', '')) : undefined
  if (!d.model.trim()) return 'Type the model ID, as the provider writes it.'
  const [context, output] = [whole(d.context), whole(d.output)]
  if (context === undefined) return 'Type how many tokens the model can read at once, such as 200,000.'
  if (output === undefined) return 'Type how many tokens the longest answer may have, such as 32,000.'
  if (!d.priced) return 'Choose whether each call has a price.'
  let price: ModelFields['price'] = null
  if (d.priced === 'yes') {
    const [input, cached, out] = [microsOf(d.priceIn), microsOf(d.priceCached || d.priceIn), microsOf(d.priceOut)]
    const write = d.priceWrite.trim() ? microsOf(d.priceWrite) : null
    if (input === undefined || cached === undefined || out === undefined || write === undefined) return 'Type the prices in dollars for a million tokens, such as 1.50.'
    price = { input, cachedInput: cached, cacheWrite: write, output: out }
  }
  return { model: d.model.trim(), name: d.name.trim() || d.model.trim(), contextTokens: context, maxOutputTokens: output, price, effort: d.effort || null, extra: d.extra.trim() || '{}', promptCache: d.promptCache }
}

/**
 * Only general pay-as-you-go addresses and a program on this machine. Each address and each price was read in the documents
 * of that service on 2026-12-30. What was not found there is left empty for the owner.
 */
export interface Preset { id: string, name: string, address: Partial<Record<ProviderFormat, string>>, keyHeader?: KeyHeader, keyPage?: string, noKey?: true, note?: string, draft?: Partial<Draft> }
export const presets: readonly Preset[] = [
  {
    id: 'zai', name: 'z.ai', address: { openai: 'https://api.z.ai/api/paas/v4' }, keyPage: 'https://z.ai/manage-apikey/apikey-list', note: 'This is the address for paying by use.',
    draft: { model: 'glm-5.4', name: 'GLM-5.4', context: '1,000,000', output: '131,072', priced: 'yes', priceIn: '1.40', priceCached: '0.26', priceOut: '4.40', effort: 'high', extra: '{"thinking":{"type":"enabled","clear_thinking":true}}' },
  },
  {
    id: 'anthropic', name: 'Anthropic', address: { anthropic: 'https://api.anthropic.com' }, keyHeader: 'x-api-key',
    note: 'The newest models there cannot work without thinking, which Corpo does not support yet. The test tells you. Claude Sonnet 5 can.',
    draft: { model: 'claude-sonnet-5', name: 'Claude Sonnet 5', context: '1,000,000', output: '128,000', priced: 'yes', priceIn: '2.00', priceCached: '0.20', priceWrite: '2.50', priceOut: '10.00', promptCache: true },
  },
  { id: 'openai', name: 'OpenAI', address: { openai: 'https://api.openai.com/v1' }, keyPage: 'https://platform.openai.com/api-keys', note: 'Some models there cost more for long requests. Type the higher price, so that a limit is never passed.' },
  { id: 'openrouter', name: 'OpenRouter', address: { openai: 'https://openrouter.ai/api/v1' }, note: 'Each model there has its own price.' },
  {
    id: 'deepseek', name: 'DeepSeek', address: { openai: 'https://api.deepseek.com', anthropic: 'https://api.deepseek.com/anthropic' }, keyHeader: 'x-api-key', keyPage: 'https://platform.deepseek.com/api_keys',
    note: 'The prices are those of the busy hours. At other times it costs half, so the real cost can be lower than what Corpo shows.',
    draft: { model: 'deepseek-flash', name: 'DeepSeek Flash', context: '1,000,000', output: '384,000', priced: 'yes', priceIn: '0.30', priceCached: '0.006', priceOut: '1.20' },
  },
  {
    id: 'ollama', name: 'Ollama on this machine', address: { openai: 'http://localhost:11434/v1', anthropic: 'http://localhost:11434' }, noKey: true,
    note: 'It needs no key. Give the model a large context in Ollama, or it forgets the start of a task. From a container, use the private address of this machine.', draft: { priced: 'no' },
  },
  { id: 'other', name: 'Other', address: {} },
]
/** With thinking on, DeepSeek wants its thoughts sent back, and Corpo keeps none. In the Anthropic format Corpo switches it off by itself. */
export const draftFor = (p: Preset, format: ProviderFormat): Draft =>
  ({ ...emptyDraft(), ...p.draft, ...p.id === 'deepseek' && format === 'openai' ? { extra: '{"thinking":{"type":"disabled"}}' } : {} })

/** What the test of a model says, in words. */
export const testResults: Record<ModelTestResult, { status: State, word: string, says: (who: string, model: string) => string }> = {
  works: { status: 'ok', word: 'Works', says: (who, model) => `${who} answered a real call, and ${model} used a tool. Agents can work with it.` },
  no_tools: { status: 'off', word: 'No tools', says: (_who, model) => `${model} answers, but cannot use tools. So it cannot be an agent.` },
  always_thinks: { status: 'off', word: 'Not usable', says: (_who, model) => `${model} cannot work without thinking, which Corpo does not support in this format. Choose another model.` },
  too_long: { status: 'off', word: 'Not clear', says: (_who, model) => `${model} used up the whole test answer before it was done. Try a lower reasoning effort.` },
  key: { status: 'off', word: 'Key refused', says: who => `${who} did not accept the key. Check that you copied all of it, and that it belongs to this address.` },
  credit: { status: 'off', word: 'No credit', says: who => `${who} knows the key, but the account has no credit left or its plan does not allow this call.` },
  model: { status: 'off', word: 'Model not known', says: (who, model) => `${who} does not know the model ID of ${model}. Copy it from the list of models there.` },
  address: { status: 'off', word: 'Address not found', says: who => `There is no such service at the address of ${who}. Check the address and the format.` },
  busy: { status: 'waiting', word: 'Busy', says: who => `${who} gets too many requests now. Test it again later.` },
  failing: { status: 'waiting', word: 'Failed', says: who => `${who} failed while it answered. Test it again later.` },
  unreachable: { status: 'waiting', word: 'Not reached', says: who => `${who} could not be reached. Check the address, and that the service runs.` },
  other: { status: 'off', word: 'Not compatible', says: who => `${who} answered, but not in a way that Corpo can use. Check the format, the address and the extra fields.` },
}

/** An amount as it may be shown. Without a price there is no amount, and never a zero that looks like one. */
export const amount = (micros: number, measured: Measured, write: (n: number) => string): string =>
  measured === 'none' || measured === 'some' && micros === 0 ? 'not measured' : measured === 'some' ? `${write(micros)} and more` : write(micros)

const nameOf = (a: ModelsAnswer, id: string | null): string => a.models.find(m => m.id === id)?.name ?? 'none'
/** Every saved model by its name, with the provider while there is more than one. */
export function savedModels(a: ModelsAnswer): [id: string, name: string][] {
  const many = a.providers.length > 1
  return a.models.map(m => [m.id, many ? `${m.name}, ${a.providers.find(p => p.id === m.providerId)?.name}` : m.name])
}
/** The saved models to choose from for one agent. The first one is no choice of its own. */
export const modelOptions = (a: ModelsAnswer): [id: string, name: string][] => [['', `The same as everyone (${nameOf(a, a.defaultModel)})`], ...savedModels(a)]
/** The same for its backup. The model that it thinks with is refused, so it is offered only while it is the choice already. */
export const backupOptions = (a: ModelsAnswer, choice: string | null, backup: string): [id: string, name: string][] => {
  const first = choice || a.defaultModel
  return [['same', `The same as everyone (${a.defaultBackup === first ? 'none' : nameOf(a, a.defaultBackup)})`], ['none', 'None'], ...savedModels(a).filter(([id]) => id !== first || id === backup)]
}
export const BACKUP_IS_FIRST = 'Its backup would be its own model, so it has none.'

/** Why a model rests, in words. */
export const restWords: Record<SwitchReason, string> = {
  credit: 'no credit', key: 'the key was not accepted', no_key: 'the key was removed', missing: 'the address or the model is not known',
  busy: 'too many requests', failing: 'it failed several times', unreachable: 'it cannot be reached',
}
