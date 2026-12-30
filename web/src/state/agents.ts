// Agents in words, and the form between text and what a version holds.
import { ref, watch, type Ref } from 'vue'
import type { AgentFields, AgentLimits, AgentLine, LimitsAnswer, RunState } from '../../../server/src/api-types.ts'
import type { Status } from '../parts/states.ts'
import { dollars, grouped, microsOf } from './format.ts'
import { useTyped } from './sending.ts'

/** Every answer that a change of this agent touches. The live stream says so too, but a moment later. */
export const touches = (id: string): string[] => ['/api/agents', `/api/agents/${id}`, '/api/plugins', '/api/models']

export const runStatus: Record<RunState, Status> = { queued: 'queued', working: 'working', asked: 'needs', stopped: 'halted', done: 'done' }
/** The question of an old run can be answered long ago, so a run only says that it asked. */
export const runWord = (s: RunState): string | undefined => s === 'asked' ? 'Asked you' : undefined

/** Where the work of an agent is shown. A turn of the Coordinator has no thread of its own. */
export const placeOf = (agent: Pick<AgentLine, 'builtin'>, work: { projectId: string, threadId: string }): string =>
  agent.builtin === 'coordinator' ? `/projects/${work.projectId}` : `/projects/${work.projectId}/${work.threadId}`

/** 1h 05m, or 5m 09s below an hour. */
export function hoursOf(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  return s >= 3600 ? `${Math.floor(s / 3600)}h ${two(Math.floor(s % 3600 / 60))}m` : `${Math.floor(s / 60)}m ${two(s % 60)}s`
}

const MIN = 60_000
export type LimitName = keyof AgentLimits
export const limitNames: readonly LimitName[] = ['ms', 'tokens', 'micros']
export const limitTitles: Record<LimitName, string> = { ms: 'Time for one task', tokens: 'Tokens for one task', micros: 'Money for one task' }
export const limitWord = (k: LimitName, n: number): string => k === 'ms' ? `${n / MIN} min` : k === 'tokens' ? `${grouped(n)} tokens` : `$${dollars(n)}`
/** As it stands in the field, without its unit. */
export const limitText = (k: LimitName, n: number): string => k === 'ms' ? String(n / MIN) : k === 'tokens' ? grouped(n) : dollars(n)
export type LimitBounds = Record<LimitName, { min: number, max: number }>
export const boundsOf = (a: LimitsAnswer): LimitBounds => ({ ms: a.bounds.taskMs, tokens: a.bounds.taskTokens, micros: a.bounds.taskMicros })
export const limitsForAll = (a: LimitsAnswer): Record<LimitName, number> => ({ ms: a.limits.taskMs, tokens: a.limits.taskTokens, micros: a.limits.taskMicros })

const wholeOf = (text: string): number | undefined => /^(\d+|\d{1,3}(,\d{3})+)$/.test(text.trim()) ? Number(text.replaceAll(',', '')) : undefined
const read: Record<LimitName, (text: string) => number | undefined> = { ms: t => Math.round(Number(t) * MIN), tokens: wholeOf, micros: microsOf }

/** The fields of a version as text. A limit is null while it is the one for everyone. */
export interface AgentDraft { name: string, about: string, prompt: string, department: string, output: string, limits: Record<LimitName, string | null> }
export type FieldName = Exclude<keyof AgentDraft, 'limits'> | LimitName
export interface Wrong { field: FieldName, says: string }

export const draftOfAgent = (f: AgentFields): AgentDraft => ({
  name: f.name, about: f.about, prompt: f.prompt, department: f.department, output: f.maxOutputTokens === null ? '' : grouped(f.maxOutputTokens),
  limits: { ms: null, tokens: null, micros: null, ...Object.fromEntries(limitNames.map(k => [k, f.limits[k] === null ? null : limitText(k, f.limits[k])])) },
})

/** What the server gets, or the first field that is not right. An agent from before may have no line about it. */
export function fieldsOfAgent(d: AgentDraft, bounds: LimitBounds, mayHaveNoLine = false): AgentFields & { maxOutputTokens: number } | Wrong {
  if (!d.name.trim()) return { field: 'name', says: 'Give the agent a name.' }
  if (!d.about.trim() && !mayHaveNoLine) return { field: 'about', says: 'Say in one line what it does.' }
  if (!d.prompt.trim()) return { field: 'prompt', says: 'Write what it should do.' }
  if (d.prompt.trim().length > 40_000) return { field: 'prompt', says: `The longest is 40,000 characters. This has ${grouped(d.prompt.trim().length)}.` }
  const limits: AgentLimits = { ms: null, tokens: null, micros: null }
  for (const k of limitNames) {
    const text = d.limits[k]
    if (text === null) continue
    const n = read[k](text)
    const { min, max } = bounds[k]
    if (n === undefined) return { field: k, says: k === 'micros' ? 'Type an amount in dollars, such as 1.50.' : 'Type a whole number, such as 500,000.' }
    if (n < min) return { field: k, says: `The smallest is ${limitWord(k, min)}.` }
    if (n > max) return { field: k, says: `The largest is ${limitWord(k, max)}.` }
    limits[k] = n
  }
  const output = wholeOf(d.output)
  if (output === undefined || output < 1000 || output > 1_000_000) return { field: 'output', says: 'Type a whole number from 1,000 to 1,000,000.' }
  return { name: d.name.trim(), about: d.about.trim(), prompt: d.prompt.trim(), department: d.department.trim(), maxOutputTokens: output, limits }
}

/** What differs between two versions, in words. */
export const fieldWords: Record<keyof AgentFields, string> = { name: 'name', about: 'line about it', prompt: 'instructions', department: 'department', maxOutputTokens: 'longest answer', limits: 'limits' }

/** What is not saved yet, as text for the clipboard. One field alone comes without its name. */
export function changesAsText(from: AgentDraft, to: AgentDraft): string {
  const all: [string, string, string][] = [
    ['Name', from.name, to.name], ['What it does', from.about, to.about], ['Department', from.department, to.department], ['Longest answer', from.output, to.output],
    ...limitNames.map((k): [string, string, string] => [limitTitles[k], from.limits[k] ?? 'the same as everyone', to.limits[k] ?? 'the same as everyone']),
    ['Instructions', from.prompt, to.prompt],
  ]
  const changed = all.filter(([, a, b]) => a !== b)
  return changed.length === 1 ? changed[0]![2] : changed.map(([name, , text]) => name === 'Instructions' ? `${name}:\n${text}` : `${name}: ${text}`).join('\n')
}

/** The name itself while nobody has it, else with the next free number. Capitals make no difference. */
export function freeName(name: string, taken: readonly string[]): string {
  const used = new Set(taken.map(t => t.normalize('NFC').trim().toLowerCase()))
  for (let n = 1; ; n++) {
    const tail = n === 1 ? '' : ` ${n}`
    const next = name.slice(0, 60 - tail.length).trimEnd() + tail
    if (!used.has(next.normalize('NFC').toLowerCase())) return next
  }
}

/** A whole form that survives a reload. Null: nothing is being written. */
export function useKept<T>(name: string): Ref<T | null> {
  const text = useTyped(name)
  const kept = ref(text.value ? JSON.parse(text.value) as T : null) as Ref<T | null>
  watch(kept, v => { text.value = v ? JSON.stringify(v) : '' }, { deep: true, flush: 'sync' })
  return kept
}

/** Shows what is wrong where it is, for the keyboard and for screen readers. */
export const focusField = (field: FieldName): void => document.querySelector<HTMLElement>(`[data-field="${field}"] :is(input, textarea)`)?.focus()
