// The backup model: when a task goes on with another model, until when it stays there, and which models rest after a failure.
// All of it follows from the database, so a restart changes nothing.
import type { ProviderMessage, ProviderTool } from '@mainactordev/steward'
import type { SwitchReason } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { PICTURE_TOKENS } from './limits.ts'
import { isBlind, setBlind } from './looks.ts'
import { getTask } from './state.ts'

const MINUTE_MS = 60_000
/** Credit and key belong to the account, and only the owner can change that. Everything else can pass by itself. */
const ofAccount = (reason: SwitchReason): boolean => reason === 'credit' || reason === 'key'
const restMs = (reason: SwitchReason): number => (ofAccount(reason) ? 30 : 5) * MINUTE_MS

/** The settings with the ids of the models for everyone. */
export const DEFAULT_MODEL = 'default_model'
export const DEFAULT_BACKUP = 'default_backup'
export function savedModel(store: Store, key: typeof DEFAULT_MODEL | typeof DEFAULT_BACKUP): string | null {
  const saved = store.get<{ value: string }>('select value from setting where key=?', key)
  return saved ? JSON.parse(saved.value) as string | null : null
}

/** `why` says why there is no backup: nobody chose one, or it is the first model itself. */
export interface Pair { first: string | null; choice: string; backup: string | null; why: 'none' | 'first' | null }
/** The two models of an agent, as they count now. */
export function pairOf(store: Store, agentId: string): Pair {
  const agent = store.get<{ model_id: string | null; backup: string | null }>('select model_id, backup from agent where id=?', agentId)!
  const first = agent.model_id ?? savedModel(store, DEFAULT_MODEL)
  const chosen = agent.backup ?? savedModel(store, DEFAULT_BACKUP) ?? 'none'
  const why = chosen === 'none' ? 'none' : chosen === first ? 'first' : null
  return { first, choice: agent.backup ?? 'same', backup: why ? null : chosen, why }
}

export interface SwitchRow {
  id: number; task_id: string; from_id: string; to_id: string; from_name: string; to_name: string; who: string; reason: SwitchReason; text: string; rested: number
  after_seq: number; after_spend: number; at: number; ended_at: number | null; ended_seq: number | null; ended_by: 'again' | 'changed' | 'end' | null
}
/** Set while the task works with its backup. */
export const openSwitch = (store: Store, taskId: string): SwitchRow | undefined => store.get<SwitchRow>('select * from model_switch where task_id=? and ended_at is null', taskId)

export interface Rest { until: number; reason: SwitchReason; text: string }
/** Nothing once the time is over. */
export function restOf(store: Store, modelId: string): Rest | undefined {
  const saved = store.get<{ rest: string | null }>('select rest from model where id=?', modelId)?.rest
  const rest = saved ? JSON.parse(saved) as Rest : undefined
  return rest && rest.until > store.now() ? rest : undefined
}

export const modelName = (store: Store, id: string): string => store.get<{ name: string }>('select name from model where id=?', id)!.name
/** Another number once the key, the address or the model was changed. */
export const revOf = (store: Store, id: string): string | undefined => store.get<{ rev: string }>(`select p.rev || '.' || m.rev rev from model m join provider p on p.id=m.provider_id where m.id=?`, id)?.rev

// Changes, only inside write()

const lastSeq = (store: Store, taskId: string): number => store.get<{ n: number }>('select coalesce(max(seq),0) n from message where task_id=?', taskId)!.n

export function startSwitch(store: Store, taskId: string, s: { from: string; to: string; reason: SwitchReason; text: string; rested: boolean }): void {
  const { who } = store.get<{ who: string }>('select p.name who from model m join provider p on p.id=m.provider_id where m.id=?', s.from)!
  const { n: spend } = store.get<{ n: number }>('select coalesce(max(id),0) n from spend where task_id=?', taskId)!
  store.run('insert into model_switch(task_id,from_id,to_id,from_name,to_name,who,reason,text,rested,after_seq,after_spend,at) values(?,?,?,?,?,?,?,?,?,?,?,?)',
    taskId, s.from, s.to, modelName(store, s.from), modelName(store, s.to), who, s.reason, s.text, s.rested ? 1 : 0, lastSeq(store, taskId), spend, store.now())
  // Whether the newest pictures can be read is a new question for another model.
  setBlind(store, taskId, false)
  store.event('task.model', { taskId }, { from: s.from, to: s.to, reason: s.reason })
}

function endSwitch(store: Store, s: SwitchRow, by: 'again' | 'changed'): void {
  store.run('update model_switch set ended_at=?, ended_seq=?, ended_by=? where id=?', store.now(), lastSeq(store, s.task_id), by, s.id)
  setBlind(store, s.task_id, false)
  store.event('task.model', { taskId: s.task_id }, { from: s.to_id, to: s.from_id, reason: by })
}

/** The owner chose other models. A task whose two models are no longer these chooses anew with its next call. */
export function endOldSwitches(store: Store): void {
  for (const s of store.all<SwitchRow>('select * from model_switch where ended_at is null')) {
    const { first, backup } = pairOf(store, getTask(store, s.task_id).agent_id)
    if (first !== s.from_id || backup !== s.to_id) endSwitch(store, s, 'changed')
  }
}

/** "Try again" on a question about a model. */
export function firstModelAgain(store: Store, taskId: string): void {
  const on = openSwitch(store, taskId)
  if (on) endSwitch(store, on, 'again')
  const { first } = pairOf(store, getTask(store, taskId).agent_id)
  if (first) endRestOfAccount(store, first)
}

export function startRest(store: Store, modelId: string, reason: SwitchReason, text: string): void {
  const rest: Rest = { until: store.now() + restMs(reason), reason, text }
  store.run(`update model set rest=? where ${ofAccount(reason) ? 'provider_id=(select provider_id from model where id=?)' : 'id=?'}`, JSON.stringify(rest), modelId)
  store.event('model.rests', {}, { model: modelId, reason })
}
export function endRest(store: Store, modelId: string): void {
  if (store.run('update model set rest=null where id=? and rest is not null', modelId)) store.event('model.rests', {}, { model: modelId, reason: null })
}

/**
 * The owner looked after it, so credit and key count as solved for every model of the provider. A call that works does not
 * say that much, because some services have free models that need no credit.
 */
export function endRestOfAccount(store: Store, modelId: string): void {
  endRest(store, modelId)
  for (const m of store.all<{ id: string }>(`select id from model where provider_id=(select provider_id from model where id=?) and json_extract(rest,'$.reason') in ('credit','key')`, modelId)) endRest(store, m.id)
}

/** Most text has three to four bytes for each token, so this is careful. */
const BYTES_PER_TOKEN = 2

/**
 * About the tokens of this request. What a service has counted in the last call is taken as it is, and only what was added
 * is estimated. The highest number, which the limits use, is several times too high to say whether a history fits.
 */
export function likelyTokens(store: Store, taskId: string, messages: readonly ProviderMessage[], tools: readonly ProviderTool[]): number {
  const last = store.get<{ tokens_in: number; start_count: number }>(
    `select tokens_in, start_count from spend where task_id=? and state='settled' and refused is null and tokens_in>0 and start_count is not null order by id desc limit 1`, taskId)
  const added = messages.slice(last?.start_count ?? 0)
  // Pictures that the model before could not read were not counted.
  const pictures = (isBlind(store, taskId) ? messages : added).reduce((n, m) => n + (m.parts?.length ?? 0), 0)
  const bytes = Buffer.byteLength(JSON.stringify(last ? added : [added, tools]), 'utf8')
  return (last?.tokens_in ?? 0) + Math.ceil(bytes / BYTES_PER_TOKEN) + pictures * PICTURE_TOKENS
}
