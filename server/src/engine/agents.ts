// What an agent is, and every way to change it. Each change is a new version, so a task can keep the one it started with.
import { originalOf } from '../agents/first.ts'
import { newId, type Store } from '../db/store.ts'
import { OwnerError } from './errors.ts'

/** Its own limits for one task. Null: the one for everyone. */
export interface OwnLimits { ms: number | null; tokens: number | null; micros: number | null }
/** What a version holds. The model, the pause and the access to plugins count at once, so they are not in here. */
export interface AgentFields {
  name: string
  /** One line for the coordinator, about what this agent does. */
  about: string
  prompt: string
  department: string
  /** Null only for an agent from before that never had one. */
  maxOutputTokens: number | null
  limits: OwnLimits
}

interface FieldRow { name: string; about: string; prompt: string; department: string; max_output_tokens: number | null; limit_ms: number | null; limit_tokens: number | null; limit_micros: number | null }
export interface AgentRow extends FieldRow { id: string; builtin: string | null; paused_at: number | null; version: number; model_id: string | null }
export interface VersionRow extends FieldRow { nr: number; person_id: string | null; created_at: number }

export interface NewAgent extends Partial<Omit<AgentFields, 'maxOutputTokens'>> {
  name: string
  prompt: string
  /** Only a name to show while no saved model is chosen. */
  model: string
  maxOutputTokens: number
  /** The name of an agent that Corpo makes itself. */
  builtin?: string
}

const NO_LIMITS: OwnLimits = { ms: null, tokens: null, micros: null }

export const fieldsOf = (r: FieldRow): AgentFields => ({
  name: r.name, about: r.about, prompt: r.prompt, department: r.department, maxOutputTokens: r.max_output_tokens,
  limits: { ms: r.limit_ms, tokens: r.limit_tokens, micros: r.limit_micros },
})

export function mustAgent(store: Store, id: string): AgentRow {
  const agent = store.get<AgentRow>('select * from agent where id=?', id)
  if (!agent) throw new OwnerError('not_found', 'There is no such agent.')
  return agent
}

/** Newest first. */
export const versionsOf = (store: Store, agentId: string): VersionRow[] => store.all<VersionRow>('select * from agent_version where agent_id=? order by nr desc', agentId)

export function mustVersion(store: Store, agentId: string, nr: number): VersionRow {
  const version = store.get<VersionRow>('select * from agent_version where agent_id=? and nr=?', agentId, nr)
  if (!version) throw new OwnerError('not_found', 'There is no such version of this agent.')
  return version
}

/** The names of the fields that are not the same. */
export const differences = (a: AgentFields, b: AgentFields): (keyof AgentFields)[] => [
  ...(['name', 'about', 'prompt', 'department', 'maxOutputTokens'] as const).filter(k => a[k] !== b[k]),
  ...(a.limits.ms !== b.limits.ms || a.limits.tokens !== b.limits.tokens || a.limits.micros !== b.limits.micros ? ['limits' as const] : []),
]

/** The only place that writes what an agent is; only inside write(). Returns the number of the new version. */
export function saveAgent(store: Store, id: string, f: AgentFields): number {
  const { nr } = store.get<{ nr: number }>('select coalesce(max(nr),0)+1 nr from agent_version where agent_id=?', id)!
  const values = [f.name, f.about, f.prompt, f.department, f.maxOutputTokens, f.limits.ms, f.limits.tokens, f.limits.micros] as const
  store.run('update agent set name=?, about=?, prompt=?, department=?, max_output_tokens=?, limit_ms=?, limit_tokens=?, limit_micros=?, version=? where id=?', ...values, nr, id)
  store.run(`insert into agent_version(name,about,prompt,department,max_output_tokens,limit_ms,limit_tokens,limit_micros,id,agent_id,nr,person_id,created_at)
    values(?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...values, newId(), id, nr, store.by, store.now())
  store.event(nr === 1 ? 'agent.added' : 'agent.changed', {}, { agent: id, version: nr })
  return nr
}

/** Only inside write(). */
export function makeAgent(store: Store, a: NewAgent): string {
  const id = newId()
  store.run(`insert into agent(id,name,prompt,model,created_at,builtin) values(?,'','',?,?,?)`, id, a.model, store.now(), a.builtin ?? null)
  saveAgent(store, id, { name: a.name, about: a.about ?? '', prompt: a.prompt, department: a.department ?? '', maxOutputTokens: a.maxOutputTokens, limits: a.limits ?? NO_LIMITS })
  return id
}

/** A task keeps the version that is the newest when it starts. Only inside write(), with its first message. */
export function keepVersion(store: Store, taskId: string): void {
  // Also for a task that ended before there were versions and that the owner opened again.
  store.run(`update task set agent_version_id=(select v.id from agent a join agent_version v on v.agent_id=a.id and v.nr=a.version where a.id=task.agent_id)
    where id=? and agent_version_id is null`, taskId)
}

// What the owner does. All of it only inside write().

const nameKey = (name: string): string => name.normalize('NFC').trim().toLowerCase()

/**
 * The coordinator finds an agent by its name, so two with the same one would get each other's work. This is no index,
 * because an old database that has two of them must still open.
 */
function mustBeFreeName(store: Store, name: string, exceptId = ''): void {
  const other = store.all<{ id: string; name: string }>('select id, name from agent').find(a => a.id !== exceptId && nameKey(a.name) === nameKey(name))
  if (other) throw new OwnerError('in_use', `There is already an agent with the name ${JSON.stringify(other.name)}. Choose another name.`)
}

export function addAgent(store: Store, f: AgentFields & { maxOutputTokens: number }): string {
  mustBeFreeName(store, f.name)
  return makeAgent(store, { ...f, model: '' })
}

/** Two pages can be open. The one that shows an older version must not undo what was saved in the other. */
function mustBeNewest(a: AgentRow, basedOn: number): void {
  if (a.version !== basedOn) throw new OwnerError('changed', `${a.name} was changed in the meantime. Load the page again and repeat your change.`)
}

function saveChange(store: Store, a: AgentRow, f: AgentFields): number {
  // Of two old agents with one name, each can still be changed.
  if (nameKey(f.name) !== nameKey(a.name)) mustBeFreeName(store, f.name, a.id)
  return saveAgent(store, a.id, f)
}

/** Returns the number of the newest version. When nothing is different, that is the one from before. */
export function changeAgent(store: Store, id: string, basedOn: number, f: AgentFields): number {
  const a = mustAgent(store, id)
  mustBeNewest(a, basedOn)
  if (!f.about && a.about) throw new OwnerError('bad_input', 'Say in one line what the agent does. The Coordinator chooses by it.')
  return differences(fieldsOf(a), f).length ? saveChange(store, a, f) : a.version
}

/** Makes a new version from an old one, or from what Corpo wrote. The original is only the instructions and the answer length. */
export function restoreAgent(store: Store, id: string, basedOn: number, version: number | 'original'): number {
  const a = mustAgent(store, id)
  mustBeNewest(a, basedOn)
  if (version !== 'original') return saveChange(store, a, fieldsOf(mustVersion(store, id, version)))
  const original = originalOf(a.builtin)
  if (!original) throw new OwnerError('bad_input', 'Corpo did not make this agent, so it has no original.')
  return saveChange(store, a, { ...fieldsOf(a), ...original })
}

/** A paused agent gets no new work. What it has already goes on. */
export function pauseAgent(store: Store, id: string, paused: boolean): void {
  const a = mustAgent(store, id)
  if (a.builtin === 'coordinator') throw new OwnerError('bad_input', 'The Coordinator cannot be paused, because nobody else gives out work.')
  if ((a.paused_at !== null) === paused) return
  store.run('update agent set paused_at=? where id=?', paused ? store.now() : null, id)
  store.event('agent.paused', {}, { agent: id, paused })
}

/** Without a task or a post nothing refers to it. */
export const hasWorked = (store: Store, id: string): boolean =>
  store.get('select 1 from task where agent_id=? union all select 1 from post where agent_id=?', id, id) !== undefined

export function removeAgent(store: Store, id: string): void {
  const a = mustAgent(store, id)
  if (a.builtin) throw new OwnerError('in_use', `Corpo made this agent, so it cannot be removed.${a.builtin === 'coordinator' ? '' : ' Pause it instead.'}`)
  if (hasWorked(store, id)) throw new OwnerError('in_use', `${a.name} has worked, and its work would lose its author. Pause it instead.`)
  store.run('delete from plugin_access where agent_id=?', id)
  store.run('delete from agent_skill where agent_id=?', id)
  store.run('delete from agent_version where agent_id=?', id)
  store.run('delete from agent where id=?', id)
  store.event('agent.removed', {}, { agent: id })
}
