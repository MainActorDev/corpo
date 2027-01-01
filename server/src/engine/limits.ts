import { createHash } from 'node:crypto'
import type { ProviderMessage, ProviderTool, Usage } from '@mainactordev/steward'
import * as z from 'zod'
import type { Measured } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { mustOwn, markTime, type Claim } from './queue.ts'
import { getTask } from './state.ts'

/** Whole micro-dollars (a millionth of a dollar) for a million tokens. */
export interface Price { input: number; cachedInput: number; /** For what goes into the cache. Without it that costs what the input costs. */ cacheWrite?: number | null; output: number }

export const isTimeZone = (timeZone: string): boolean => {
  try { return Boolean(new Intl.DateTimeFormat('en', { timeZone })) } catch { return false }
}

const amount = z.int().positive()
const LimitsSchema = z.object({
  runMs: amount,
  runTokens: amount,
  runMicros: amount,
  dayMicros: amount,
  /** Runs that may work at the same time. */
  atOnce: z.int().min(1).max(5),
  timeZone: z.string().refine(isTimeZone, 'unknown time zone'),
})
export type Limits = z.output<typeof LimitsSchema>
export type LimitName = 'time' | 'tokens' | 'money' | 'day'

const DEFAULTS: Limits = { runMs: 30 * 60_000, runTokens: 1_000_000, runMicros: 1_000_000, dayMicros: 5_000_000, atOnce: 4, timeZone: 'UTC' }

export function getLimits(store: Store): Limits {
  const saved = store.get<{ value: string }>(`select value from setting where key='limits'`)
  return saved ? LimitsSchema.parse({ ...DEFAULTS, ...JSON.parse(saved.value) as Partial<Limits> }) : DEFAULTS
}

/** What a new task of this agent may use: the agent's own limit where it has one, else the one for everyone. */
export function taskLimits(store: Store, agentId: string): Pick<Limits, 'runMs' | 'runTokens' | 'runMicros'> {
  const all = getLimits(store)
  const own = store.get<{ ms: number | null; tokens: number | null; micros: number | null }>('select limit_ms ms, limit_tokens tokens, limit_micros micros from agent where id=?', agentId)
  return { runMs: own?.ms ?? all.runMs, runTokens: own?.tokens ?? all.runTokens, runMicros: own?.micros ?? all.runMicros }
}

/** Of the schedule that started this task, if one did. */
const scheduleLimits = (store: Store, taskId: string): Pick<Limits, 'runMs' | 'runMicros'> | undefined =>
  store.get('select s.limit_ms runMs, s.limit_micros runMicros from schedule_run r join schedule s on s.id=r.schedule_id where r.task_id=?', taskId)

/** Only inside write(). The limits of a task apply to new tasks; the day, its time zone and the runs at the same time apply at once. */
export function saveLimits(store: Store, change: Partial<Limits>): void {
  putSetting(store, 'limits', LimitsSchema.parse({ ...getLimits(store), ...change }))
  store.event('limits.changed', {})
}

function putSetting(store: Store, key: string, value: unknown): void {
  store.run('insert into setting(key,value) values(?,?) on conflict(key) do update set value=excluded.value', key, JSON.stringify(value))
}

/** Making a formatter takes much longer than using it, and Home asks for hundreds of times. One for each time zone is kept. */
function formatterFor(options: Intl.DateTimeFormatOptions): (timeZone: string) => Intl.DateTimeFormat {
  const made = new Map<string, Intl.DateTimeFormat>()
  return timeZone => {
    const known = made.get(timeZone) ?? new Intl.DateTimeFormat('en-US', { ...options, timeZone })
    made.set(timeZone, known)
    return known
  }
}
const DATE = { year: 'numeric', month: '2-digit', day: '2-digit' } as const
const dateIn = formatterFor(DATE)
const clockIn = formatterFor({ ...DATE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })

/** The date in the owner's time zone, as 2026-12-31. */
export function dayOf(at: number, timeZone: string): string {
  const p = Object.fromEntries(dateIn(timeZone).formatToParts(at).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

/** The first moment of a day in this time zone. Searched for, because the clock can change at midnight itself. */
export function startOfDay(day: string, timeZone: string): number {
  const noon = Date.parse(`${day}T12:00:00Z`)
  // In minutes, and no place is as far from UTC as a whole day.
  let [before, start] = [-36 * 60, 12 * 60]
  while (start - before > 1) {
    const middle = Math.floor((before + start) / 2)
    if (dayOf(noon + middle * 60_000, timeZone) >= day) start = middle
    else before = middle
  }
  return noon + start * 60_000
}

const DAY_MS = 24 * 60 * 60_000
/** The day `back` days before this one. Counted on the calendar, so a change of the clock does not matter. */
export const dayBefore = (day: string, back: number): string => new Date(Date.parse(`${day}T00:00:00Z`) - back * DAY_MS).toISOString().slice(0, 10)

/** What the clock on the wall shows there, as the moment at which it shows the same in UTC. */
function wallClock(at: number, timeZone: string): number {
  const p = Object.fromEntries(clockIn(timeZone).formatToParts(at).map(x => [x.type, x.value]))
  return Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`)
}

/** When it is this time (HH:MM) on this day there. A time that comes twice means the first one, and one that does not exist the first moment after the gap. */
export function momentOf(day: string, time: string, timeZone: string): number {
  const wanted = Date.parse(`${day}T${time}:00Z`)
  // With the distance to UTC of the day before and of the day after. They differ only around a change of the clock.
  const [early, late] = [-DAY_MS, DAY_MS].map(far => wanted + (wanted + far - wallClock(wanted + far, timeZone))).sort((a, b) => a - b) as [number, number]
  for (const at of [early, late]) if (wallClock(at, timeZone) === wanted) return at
  let [before, after] = [early / 60_000, late / 60_000]
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2)
    if (wallClock(middle * 60_000, timeZone) >= wanted) after = middle
    else before = middle
  }
  return after * 60_000
}

/** When the clock there shows on this day what it shows at this moment. A time that does not exist on it means the first moment after the gap. */
export function sameTimeOn(day: string, at: number, timeZone: string): number {
  const timeOf = (moment: number) => new Date(wallClock(moment, timeZone)).toISOString().slice(11, 16)
  const minute = momentOf(day, timeOf(at), timeZone)
  return timeOf(minute) === timeOf(at) ? minute + at % 60_000 : minute
}

const extraKey = (day: string) => `day_extra:${day}`

/** What may be spent on this day: the setting plus what the owner added for the day. */
export function dayLimit(store: Store, day: string): number {
  const extra = store.get<{ value: string }>('select value from setting where key=?', extraKey(day))
  return getLimits(store).dayMicros + (extra ? Number(extra.value) : 0)
}

/**
 * More than the tokens that one picture takes at any of the services. Their documents count about 1,600 for a picture of
 * this size, some up to three times that. The bytes of a picture say nothing about its tokens, so they are never counted.
 */
export const PICTURE_TOKENS = 8000
const pictureTokens = (m: ProviderMessage): number => (m.parts?.length ?? 0) * PICTURE_TOKENS

/**
 * More than the tokens this request can have. A token of text is never less than one byte, so the bytes of the whole
 * request body are always at least its tokens. The body here has every field the real one has; the JSON around each
 * message takes more bytes than the marks a model puts around it. Pictures are given as checksums and count for themselves.
 */
export function inputUpperBound(model: string, messages: ProviderMessage[], tools: ProviderTool[], params: object): number {
  return Buffer.byteLength(JSON.stringify({ model, stream: true, stream_options: { include_usage: true }, messages, tools, tool_choice: 'auto', ...params }), 'utf8')
    + messages.reduce((sum, m) => sum + pictureTokens(m), 0)
}

export interface InputBound {
  /** At least the tokens of this request. */
  tokens: number
  /** Names the model, the tools and all messages of this request, for the check at the next call. */
  hash: string
  count: number
}

/**
 * The same promise, but closer. When this request starts with exactly the request of the task's last settled call, the
 * service has already counted that part, and only what was added counts in bytes. When anything earlier is different,
 * every byte counts. Another saved model counts in its own way, so its numbers are not used. `hidden`: tokens that the
 * service adds by itself.
 */
export function inputBound(store: Store, taskId: string, model: string, messages: ProviderMessage[], tools: ProviderTool[], params: object, modelId: string | null = null, hidden = 0): InputBound {
  const whole = inputUpperBound(model, messages, tools, params) + hidden
  const settled = store.get<{ tokens_in: number; start_hash: string; start_count: number; model_id: string | null }>(
    `select tokens_in, start_hash, start_count, model_id from spend where task_id=? and state='settled' and refused is null and tokens_in>0 and start_hash is not null
     order by id desc limit 1`, taskId)
  const last = settled?.model_id === modelId ? settled : undefined
  const hash = createHash('sha256').update(JSON.stringify({ model, tools, params }))
  let unchanged = false
  let added = 0
  messages.forEach((m, i) => {
    const line = `\n${JSON.stringify(m)}`
    hash.update(line)
    if (unchanged) added += Buffer.byteLength(line, 'utf8') + pictureTokens(m)
    if (i + 1 === last?.start_count) unchanged = hash.copy().digest('hex') === last.start_hash
  })
  return { tokens: last && unchanged ? Math.min(whole, last.tokens_in + added) : whole, hash: hash.digest('hex'), count: messages.length }
}

/** The highest that a token of input can cost. */
const highestInput = (p: Price): number => Math.max(p.input, p.cachedInput, p.cacheWrite ?? 0)

const cost = (parts: readonly (readonly [tokens: number, perMillion: number])[]): number =>
  Math.ceil(parts.reduce((sum, [tokens, price]) => sum + tokens * price, 0) / 1_000_000)

export type Reservation =
  | { ok: true; spendId: number }
  | { ok: false; limit: LimitName; day: string; dayLimit: number }

const EVERY_CALL = 'select coalesce(sum(priced=1),0) priced, coalesce(sum(priced=0),0) unpriced from spend where refused is null'
/**
 * Whether the sum of some calls says all that was spent. Before the first call it depends on the models: when none of
 * those that can be used has a price, a zero would be a claim that nobody can make.
 */
export function measuredOf(calls: { priced: number; unpriced: number }, noPriceAhead: boolean): Measured {
  if (calls.unpriced === 0) return calls.priced === 0 && noPriceAhead ? 'none' : 'all'
  return calls.priced === 0 ? 'none' : 'some'
}
export const measuredInTask = (store: Store, taskId: string, noPriceAhead: boolean): Measured =>
  measuredOf(store.get<{ priced: number; unpriced: number }>(`${EVERY_CALL} and task_id=?`, taskId)!, noPriceAhead)
export const measuredOnDay = (store: Store, day: string, noPriceAhead: boolean): Measured =>
  measuredOf(store.get<{ priced: number; unpriced: number }>(`${EVERY_CALL} and day=?`, day)!, noPriceAhead)

export const used = (store: Store, taskId: string) => ({
  ms: store.get<{ n: number }>('select coalesce(sum(used_ms),0) n from run where task_id=?', taskId)!.n,
  ...store.get<{ micros: number; tokens: number }>('select coalesce(sum(micros),0) micros, coalesce(sum(tokens),0) tokens from spend where task_id=?', taskId)!,
})

export function remainingMs(store: Store, taskId: string): number {
  return getTask(store, taskId).limit_ms - used(store, taskId).ms
}

/**
 * Checks every limit and saves the highest possible cost of one model call, in one transaction with the check. Without a
 * price the cost is not known, so only time and tokens can stop the work.
 */
export function reserve(store: Store, claim: Claim, call: { model: string; modelId: string | null; price: Price | null; input: InputBound; maxOutput: number }): Reservation {
  mustOwn(store, claim)
  markTime(store, claim.runId)
  const task = getTask(store, claim.taskId)
  const before = used(store, task.id)
  const tokens = call.input.tokens + call.maxOutput
  const micros = call.price ? cost([[call.input.tokens, highestInput(call.price)], [call.maxOutput, call.price.output]]) : 0
  const day = dayOf(store.now(), getLimits(store).timeZone)
  const spentToday = store.get<{ n: number }>('select coalesce(sum(micros),0) n from spend where day=?', day)!.n
  const limit: LimitName | undefined =
    before.ms >= task.limit_ms ? 'time'
    : before.tokens + tokens > task.limit_tokens ? 'tokens'
    : call.price && before.micros + micros > task.limit_micros ? 'money'
    : call.price && spentToday + micros > dayLimit(store, day) ? 'day'
    : undefined
  if (limit) return { ok: false, limit, day, dayLimit: dayLimit(store, day) }
  const { id } = store.get<{ id: number }>(
    `insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,created_at,start_hash,start_count,model_id,priced,after_seq)
     values(?,?,?,?,'open',?,?,?,?,?,?,?,?,(select coalesce(max(seq),0) from message where task_id=?)) returning id`,
    claim.runId, task.id, call.model, day, micros, tokens, micros, store.now(), call.input.hash, call.input.count, call.modelId, call.price ? 1 : 0, task.id)!
  store.event('spend.reserved', { taskId: task.id, runId: claim.runId }, { spend: id, micros })
  return { ok: true, spendId: id }
}

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0

/** Replaces a reservation with the real cost. Without a usable token count the full reservation stays. */
export function settle(store: Store, claim: Claim, spendId: number, usage: Usage | null, price: Price | null): void {
  if (!usage || !isCount(usage.promptTokens) || !isCount(usage.completionTokens)) {
    keepOpenCalls(store, claim.runId)
    return
  }
  const cached = Math.min(isCount(usage.cacheReadTokens) ? usage.cacheReadTokens : 0, usage.promptTokens)
  const written = Math.min(isCount(usage.cacheWriteTokens) ? usage.cacheWriteTokens : 0, usage.promptTokens - cached)
  const micros = price ? cost([[usage.promptTokens - cached - written, price.input], [cached, price.cachedInput], [written, price.cacheWrite ?? Math.max(price.input, price.cachedInput)], [usage.completionTokens, price.output]]) : 0
  store.run(`update spend set state='settled', micros=?, tokens=?, tokens_in=?, tokens_cached=?, tokens_out=?, closed_at=? where id=? and state='open'`,
    micros, usage.promptTokens + usage.completionTokens, usage.promptTokens, cached, usage.completionTokens, store.now(), spendId)
  store.event('spend.settled', { taskId: claim.taskId, runId: claim.runId }, { spend: spendId, micros })
}

/** The service turned the call down before doing any work, or never got it (status 0), so nothing was billed and the reservation goes back. */
export function release(store: Store, claim: Claim, spendId: number, status: number): void {
  if (store.run(`update spend set state='settled', micros=0, tokens=0, tokens_in=0, tokens_cached=0, tokens_out=0, refused=?, closed_at=? where id=? and state='open'`,
    status, store.now(), spendId) === 0) return
  store.event('spend.settled', { taskId: claim.taskId, runId: claim.runId }, { spend: spendId, micros: 0 })
}

/** A call that failed, timed out or was cut may still have been paid for: its full reservation stays as spent. */
export function keepOpenCalls(store: Store, runId: string): void {
  if (store.run(`update spend set state='kept', closed_at=? where run_id=? and state='open'`, store.now(), runId) === 0) return
  store.event('spend.kept', { taskId: store.get<{ task_id: string }>('select task_id from run where id=?', runId)!.task_id, runId })
}

/** "More time": as much again as a new task of this agent, or of its schedule, gets; for the day limit, for that day. */
export function addAllowance(store: Store, taskId: string, reached: { limit?: string; day?: string; dayLimit?: number }): void {
  if (reached.limit !== 'day' || !reached.day) {
    const l = { ...taskLimits(store, getTask(store, taskId).agent_id), ...scheduleLimits(store, taskId) }
    store.run('update task set limit_ms=limit_ms+?, limit_tokens=limit_tokens+?, limit_micros=limit_micros+? where id=?', l.runMs, l.runTokens, l.runMicros, taskId)
    return
  }
  // Several tasks can stop at the same day limit. Saying "more time" to each must raise the day once, not once per task.
  if (dayLimit(store, reached.day) !== reached.dayLimit) return
  const { dayMicros } = getLimits(store)
  const extra = reached.dayLimit - dayMicros
  putSetting(store, extraKey(reached.day), extra + dayMicros)
  store.event('limits.changed', {})
}
