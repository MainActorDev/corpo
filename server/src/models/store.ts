// The AI providers and models that the owner entered, and who thinks with which one. Nothing here ever gives a key to a browser or a log.
import type { BackupInfo, ModelFields, ModelInfo, ModelTestResult, ModelUse, ProviderFields, ProviderFormat, ProviderInfo, PictureTest } from '../api-types.ts'
import { serviceAddress } from '../address.ts'
import { newId, type Store } from '../db/store.ts'
import { DEFAULT_BACKUP, DEFAULT_MODEL, endOldSwitches, endRestOfAccount, pairOf, restOf, savedModel } from '../engine/backup.ts'
import { OwnerError } from '../engine/errors.ts'
import type { Vault } from '../secrets.ts'
import { connect, effortFor, type ConnectOptions, type ModelAnswer, type ModelInUse, type ModelRow, type ProviderRow } from './connect.ts'
import { PROTECTED } from './http.ts'
import { probe } from './probe.ts'

/** Under this name the key of z.ai was saved before there were providers. */
const OLD_KEY = 'zai'
const MAX_EXTRA = 4000

/** A key opens only for the provider, the format and the address that it was entered for. */
export const purposeOfProvider = (p: Pick<ProviderRow, 'id' | 'format' | 'address'>): string => `provider.${JSON.stringify([p.id, p.format, p.address])}`

export const PLACE = 'Settings, AI models'

const bad = (message: string) => new OwnerError('bad_input', message)
const missing = (what: string) => new OwnerError('not_found', `There is no such ${what}.`)

function cleanProvider(f: ProviderFields): ProviderFields {
  const checked = serviceAddress(f.address, f.format === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1')
  if ('refused' in checked) throw bad(checked.refused)
  // Some copy the whole address of a call.
  return { ...f, address: checked.address.replace(f.format === 'anthropic' ? /\/messages$/ : /\/chat\/completions$/, '') }
}

function cleanModel(f: ModelFields, format: ProviderFormat): ModelFields {
  if (f.maxOutputTokens >= f.contextTokens) throw bad('The longest answer must be smaller than what the model can read at once.')
  if (f.price && f.price.input === 0 && f.price.output === 0) throw bad('A price of zero is no price. Choose "No price for each call" instead.')
  let extra: unknown
  try { extra = JSON.parse(f.extra.trim() || '{}') } catch { throw bad('The extra fields are not JSON. Write them like {"top_p": 0.9}.') }
  if (typeof extra !== 'object' || extra === null || Array.isArray(extra)) throw bad('The extra fields must be one JSON object, like {"top_p": 0.9}.')
  const names = Object.keys(extra)
  const taken = names.find(n => PROTECTED.has(n) || (format === 'anthropic' && n === 'thinking'))
  if (taken) throw bad(`The extra fields must not hold ${JSON.stringify(taken)}, because Corpo sets that itself.`)
  if (f.effort && names.includes(format === 'anthropic' ? 'output_config' : 'reasoning_effort')) throw bad('The reasoning effort is set twice. Take it out of the extra fields.')
  const text = JSON.stringify(extra)
  if (text.length > MAX_EXTRA) throw bad(`The extra fields are longer than ${MAX_EXTRA} characters.`)
  const promptCache = format === 'anthropic' && f.promptCache
  if (promptCache && f.price && f.price.cacheWrite === null) throw bad('With the prompt cache on, a price for writing the cache is needed.')
  return { ...f, extra: text, promptCache }
}

/** They answer, but not in a way that an agent can work with. */
const UNFIT: Partial<Record<ModelTestResult, string>> = {
  no_tools: 'cannot use tools, so it cannot be an agent',
  always_thinks: 'cannot work without thinking, which Corpo does not support in this format',
}

export interface ModelsOptions extends Pick<ConnectOptions, 'timeoutMs'> {
  testMs?: number
  /** For tests and the demo: makes the call itself. */
  connect?: typeof connect
}

/** The default model with its provider and key, for the trial, which works outside this database. */
export function chosenModel(store: Store, vault: Vault): { p: ProviderRow; m: ModelRow; key: string | null } | undefined {
  const m = store.get<ModelRow>('select * from model where id=?', savedModel(store, DEFAULT_MODEL))
  const p = m && store.get<ProviderRow>('select * from provider where id=?', m.provider_id)
  if (!p || p.key_removed) return undefined
  return { p, m, key: p.sealed === null ? null : vault.open(purposeOfProvider(p), p.sealed).toString('utf8') }
}

export type Models = ReturnType<typeof openModels>

export function openModels(store: Store, vault: Vault, options: ModelsOptions = {}) {
  const make = options.connect ?? connect
  const providerRow = (id: string) => store.get<ProviderRow>('select * from provider where id=?', id)
  const modelRow = (id: string) => store.get<ModelRow>('select * from model where id=?', id)
  const mustProvider = (id: string) => { const p = providerRow(id); if (!p) throw missing('provider'); return p }
  const mustModel = (id: string) => { const m = modelRow(id); if (!m) throw missing('model'); return m }
  const seal = (p: Pick<ProviderRow, 'id' | 'format' | 'address'>, key: string) => vault.seal(purposeOfProvider(p), Buffer.from(key, 'utf8'))
  const keyOf = (p: ProviderRow): string | null => p.sealed === null ? null : vault.open(purposeOfProvider(p), p.sealed).toString('utf8')
  const changed = (type: string, data: Record<string, string> = {}) => store.event(type, {}, data)

  const defaultId = () => savedModel(store, DEFAULT_MODEL)
  const setDefault = (id: string | null, key = DEFAULT_MODEL) => store.run('insert into setting(key,value) values(?,?) on conflict(key) do update set value=excluded.value', key, JSON.stringify(id))

  // The key from before is sealed under its old name. It moves in one step, so a crash loses nothing.
  const old = store.get<{ sealed: string }>('select sealed from secret where name=?', OLD_KEY)
  if (old) {
    store.write(() => {
      const p = providerRow(OLD_KEY)
      if (p && p.sealed === null && !p.key_removed) store.run('update provider set sealed=? where id=?', seal(p, vault.open(`secret.${OLD_KEY}`, old.sealed).toString('utf8')), p.id)
      store.run('delete from secret where name=?', OLD_KEY)
    })
  }

  /** Who would think with something else, or with nothing, if these models were gone. */
  function usersOf(ids: readonly string[]): string[] {
    const agents = store.all<{ name: string; model_id: string | null; backup: string | null }>('select name, model_id, backup from agent order by created_at, rowid')
    const has = (id: string | null) => id !== null && ids.includes(id)
    return [
      ...(has(defaultId()) ? ['the default for all agents'] : []), ...agents.filter(a => has(a.model_id)).map(a => a.name),
      ...(has(savedModel(store, DEFAULT_BACKUP)) ? ['the default backup'] : []), ...agents.filter(a => has(a.backup)).map(a => `the backup of ${a.name}`),
    ]
  }
  function mustBeUnused(ids: readonly string[], what: string): void {
    const users = usersOf(ids)
    if (users.length) throw new OwnerError('in_use', `${what} is in use: ${users.join(', ')}. Choose another model there first.`)
  }

  /** Nothing that was found out or counted at the old place holds at the new one. */
  const forget = (modelIds: readonly string[], ways: boolean): void => {
    for (const id of modelIds) {
      store.run('update model set tested_at=null, test_result=null, test_status=null, rest=null, rev=rev+1 where id=?', id)
      if (!ways) continue
      store.run(`update model set answer_limit='max_tokens', usage_asked=1, thinking_field=1, reports_usage=null, images=null, images_test=null where id=?`, id)
      store.run('update spend set start_hash=null where model_id=?', id)
    }
  }
  const modelsOf = (providerId: string): string[] => store.all<{ id: string }>('select id from model where provider_id=?', providerId).map(m => m.id)

  const priceColumns = ({ price }: ModelFields) => [price?.input ?? null, price?.cachedInput ?? null, price?.cacheWrite ?? null, price?.output ?? null] as const

  function addModel(providerId: string, fields: ModelFields): string {
    const p = mustProvider(providerId)
    const f = cleanModel(fields, p.format)
    const id = newId()
    store.run(`insert into model(id,provider_id,model,name,context_tokens,max_output_tokens,price_in,price_cached,price_write,price_out,effort,extra,prompt_cache,created_at)
      values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, p.id, f.model, f.name, f.contextTokens, f.maxOutputTokens, ...priceColumns(f), f.effort, f.extra, f.promptCache ? 1 : 0, store.now())
    // Only when nothing was chosen before. Later the owner alone changes it.
    if (defaultId() === null) setDefault(id)
    changed('model.added', { model: id })
    return id
  }

  const restInfo = (id: string): ModelInfo['rest'] => {
    const rest = restOf(store, id)
    return rest ? { until: rest.until, reason: rest.reason } : null
  }
  const backupOf = (agentId: string): BackupInfo => {
    const { choice, backup, why } = pairOf(store, agentId)
    return { backup: choice, backupNow: backup, noBackup: why }
  }
  /** One that an agent can work with. */
  const mustFit = (id: string): ModelRow => {
    const m = mustModel(id)
    const unfit = UNFIT[m.test_result as ModelTestResult]
    if (unfit) throw bad(`The model ${m.name} ${unfit}.`)
    return m
  }
  const mustAgent = (id: string) => {
    const agent = store.get<{ name: string }>('select name from agent where id=?', id)
    if (!agent) throw missing('agent')
    return agent
  }

  return {
    // For the runner

    /** The model of this agent now, or why there is none. With `modelId` it is that one. */
    forAgent(agentId: string, routing: boolean, modelId?: string): ModelAnswer {
      const chosen = modelId ?? store.get<{ model_id: string | null }>('select model_id from agent where id=?', agentId)?.model_id ?? defaultId()
      const m = chosen === null ? undefined : modelRow(chosen)
      if (!m) return { none: `No AI model is set up on this server yet, so the agent could not work. Add an AI provider under ${PLACE}, then choose "Try again".` }
      const p = providerRow(m.provider_id)!
      const unfit = UNFIT[m.test_result as ModelTestResult]
      if (unfit) return { none: `The model ${m.name} ${unfit}. Choose another one under ${PLACE}, then choose "Try again".` }
      if (p.key_removed) return { none: `The key of ${p.name} was removed, so the agent could not work. Save one under ${PLACE}, then choose "Try again".`, noKey: true }
      const key = keyOf(p)
      if (key !== null) store.write(() => store.run('update provider set key_used_at=? where id=?', store.now(), p.id))
      return make(p, m, key, effortFor(m, routing), { timeoutMs: options.timeoutMs })
    },

    // For the pages

    providers: (): ProviderInfo[] => store.all<ProviderRow>('select * from provider order by created_at, rowid').map(p => ({
      id: p.id, name: p.name, format: p.format, address: p.address, keyHeader: p.key_header,
      key: p.key_removed ? 'removed' : p.sealed === null ? 'none' : 'saved', keyAddedAt: p.key_added_at, keyUsedAt: p.key_used_at,
    })),
    models: (): ModelInfo[] => store.all<ModelRow>('select * from model order by created_at, rowid').map(m => ({
      id: m.id, providerId: m.provider_id, model: m.model, name: m.name, contextTokens: m.context_tokens, maxOutputTokens: m.max_output_tokens,
      price: m.price_in === null ? null : { input: m.price_in, cachedInput: m.price_cached!, cacheWrite: m.price_write, output: m.price_out! },
      effort: m.effort, extra: m.extra, promptCache: m.prompt_cache === 1,
      found: m.reports_usage === null ? null : { answerLimit: m.answer_limit, usageAsked: m.usage_asked === 1, reportsUsage: m.reports_usage === 1 },
      readsPictures: m.images === null ? 'unknown' : m.images === 1 ? 'yes' : 'no',
      pictureTest: m.images_test === null ? null : JSON.parse(m.images_test) as PictureTest,
      lastTest: m.tested_at === null ? null : { at: m.tested_at, result: m.test_result as ModelTestResult, status: m.test_status },
      rest: restInfo(m.id),
    })),
    defaultId,
    defaultBackup: () => savedModel(store, DEFAULT_BACKUP),
    backupOf,
    uses: (): ModelUse[] => store.all<{ id: string; name: string; model_id: string | null }>(
      `select id, name, model_id from agent order by builtin is 'coordinator' desc, created_at, rowid`).map(a => ({ agent: { id: a.id, name: a.name }, choice: a.model_id, ...backupOf(a.id) })),

    // Changes, only inside write()

    addProvider(fields: ProviderFields, key: string, model?: ModelFields): { providerId: string; modelId: string | null } {
      const f = cleanProvider(fields)
      const id = newId()
      const now = store.now()
      store.run('insert into provider(id,name,format,address,key_header,sealed,key_added_at,created_at) values(?,?,?,?,?,?,?,?)',
        id, f.name, f.format, f.address, f.keyHeader, key ? seal({ id, ...f }, key) : null, key ? now : null, now)
      changed('provider.added', { provider: id })
      return { providerId: id, modelId: model ? addModel(id, model) : null }
    },

    /** Without a key the saved one stays, but only for the same address and format. An empty one says that there is none. */
    changeProvider(id: string, fields: ProviderFields, key?: string): void {
      const p = mustProvider(id)
      const f = cleanProvider(fields)
      const moved = f.address !== p.address || f.format !== p.format
      if (moved && key === undefined && (p.sealed !== null || p.key_removed)) throw bad('A key belongs to one address and one format. Type the key again for the new one.')
      if (f.format !== p.format) {
        store.run(`update model set prompt_cache=0 where provider_id=?`, id)
        if (f.format === 'anthropic') for (const m of store.all<ModelRow>('select * from model where provider_id=?', id)) {
          if ('thinking' in (JSON.parse(m.extra) as object)) throw bad(`The extra fields of ${m.name} hold "thinking", which does not go with the Anthropic format. Take it out first.`)
        }
      }
      store.run('update provider set name=?, format=?, address=?, key_header=?, rev=rev+1 where id=?', f.name, f.format, f.address, f.keyHeader, id)
      if (key !== undefined) {
        store.run('update provider set sealed=?, key_added_at=?, key_used_at=null, key_removed=0 where id=?', key ? seal({ id, ...f }, key) : null, key ? store.now() : null, id)
      }
      if (moved || key !== undefined || f.keyHeader !== p.key_header) forget(modelsOf(id), moved)
      changed('provider.changed', { provider: id })
    },

    removeKey(id: string): void {
      mustProvider(id)
      store.run('update provider set sealed=null, key_added_at=null, key_used_at=null, key_removed=1, rev=rev+1 where id=?', id)
      forget(modelsOf(id), false)
      changed('provider.changed', { provider: id })
    },

    removeProvider(id: string): void {
      const p = mustProvider(id)
      mustBeUnused(modelsOf(id), `A model of ${p.name}`)
      store.run('delete from model where provider_id=?', id)
      store.run('delete from provider where id=?', id)
      changed('provider.removed', { provider: id })
    },

    addModel,

    changeModel(id: string, fields: ModelFields): void {
      const m = mustModel(id)
      const f = cleanModel(fields, mustProvider(m.provider_id).format)
      store.run(`update model set model=?, name=?, context_tokens=?, max_output_tokens=?, price_in=?, price_cached=?, price_write=?, price_out=?, effort=?, extra=?, prompt_cache=? where id=?`,
        f.model, f.name, f.contextTokens, f.maxOutputTokens, ...priceColumns(f), f.effort, f.extra, f.promptCache ? 1 : 0, id)
      // A new name or price changes nothing about the calls.
      if (f.model !== m.model) forget([id], true)
      else if (f.effort !== m.effort || f.extra !== m.extra || Number(f.promptCache) !== m.prompt_cache || f.maxOutputTokens !== m.max_output_tokens) forget([id], false)
      changed('model.changed', { model: id })
    },

    removeModel(id: string): void {
      const m = mustModel(id)
      mustBeUnused([id], m.name)
      store.run('delete from model where id=?', id)
      changed('model.removed', { model: id })
    },

    /** `agentId` null is the default for all. `modelId` null gives an agent the default again. */
    choose(agentId: string | null, modelId: string | null): void {
      if (agentId === null && modelId === null) throw bad('There must be a default model.')
      if (agentId !== null) mustAgent(agentId)
      if (modelId !== null) mustFit(modelId)
      if (agentId === null) setDefault(modelId!)
      else store.run('update agent set model_id=? where id=?', modelId, agentId)
      changed('model.chosen', { model: modelId ?? '' })
      endOldSwitches(store)
    },

    /** `agentId` null is the backup for everyone. `choice` is "same" as everyone, "none" or the id of a model. */
    chooseBackup(agentId: string | null, choice: string): void {
      if (agentId === null && choice === 'same') throw bad('Choose a model as the backup for everyone, or none.')
      const agent = agentId === null ? null : mustAgent(agentId)
      const m = choice === 'same' || choice === 'none' ? null : mustFit(choice)
      if (agent && m && pairOf(store, agentId!).first === m.id) throw bad(`${agent.name} already thinks with ${m.name}, so it cannot be the backup too. Choose another model.`)
      if (agentId === null) setDefault(m?.id ?? null, DEFAULT_BACKUP)
      else store.run('update agent set backup=? where id=?', choice === 'same' ? null : choice, agentId)
      changed('model.backup', { model: m?.id ?? '' })
      endOldSwitches(store)
    },

    /** One tiny real call. Returns how to save the result; that counts only while model and provider are unchanged. */
    async test(id: string): Promise<() => { result: ModelTestResult; status: number | null }> {
      const m = mustModel(id)
      const p = mustProvider(m.provider_id)
      if (p.key_removed) throw bad(`${p.name} has no key. Save one first.`)
      const { result, status, found, pictures } = await probe(p, m, keyOf(p), options.testMs)
      return () => {
        const [now, at] = [modelRow(id), providerRow(p.id)]
        if (now?.rev === m.rev && at?.rev === p.rev) {
          store.run('update model set tested_at=?, test_result=?, test_status=? where id=?', store.now(), result, status, id)
          if (found) store.run('update model set answer_limit=?, usage_asked=?, thinking_field=?, reports_usage=? where id=?', found.answer_limit, found.usage_asked, found.thinking_field, found.reports_usage, id)
          if (pictures) {
            store.run('update model set images_test=? where id=?', JSON.stringify(pictures.why), id)
            // Without any answer, what was known before still holds.
            if (pictures.why.kind !== 'no_answer') store.run('update model set images=? where id=?', pictures.reads === null ? null : Number(pictures.reads), id)
          }
          changed('model.tested', { model: id, result })
          if (result === 'works') endRestOfAccount(store, id)
        }
        return { result, status }
      }
    },
  }
}

/** True when the key of every provider opens with this master key. */
export const providerKeysOpen = (store: Store, vault: Vault): boolean => store.all<ProviderRow>('select * from provider where sealed is not null').every(p => {
  try { return vault.open(purposeOfProvider(p), p.sealed!).length > 0 } catch { return false }
})

/** The name that is shown for an agent's model: the one that its next call goes to. */
export const MODEL_OF_AGENT = `coalesce((select m.model from model m where m.id=coalesce(a.model_id,(select json_extract(value,'$') from setting where key='default_model'))), a.model)`

export type { ModelInUse }
