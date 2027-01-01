// Builds the list of steps of a task from what is saved. Nothing here is stored a second time.
import type { ProviderMessage } from '@mainactordev/steward'
import type { Step, StepKind, StepLine, SwitchReason } from '../api-types.ts'
import type { SwitchRow } from '../engine/backup.ts'
import type { Engine } from '../engine/engine.ts'
import { CUT, NOT_RUN, TOO_LONG, type MessageKind } from '../engine/history.ts'
import { resultFiles } from '../engine/results.ts'
import { DECIDE } from '../engine/coordinator.ts'
import { NEITHER } from '../engine/decision.ts'
import { DESIGNER_TOO_LONG } from '../engine/designer.ts'
import { ANSWERED } from '../engine/questions.ts'
import { MAIN } from '../engine/skill-files.ts'
import { OPEN_SKILL, skillsOfTask, type KeptSkill } from '../engine/skills.ts'
import { projectPath } from '../files.ts'
import { picturesOfRun } from './design.ts'

const DETAIL_BYTES = 20 * 1024
const LINE_LENGTH = 120

interface MessageRow { seq: number; run_id: string; kind: MessageKind; body: string; created_at: number; failed: number }
interface SpendRow {
  id: number; run_id: string; state: 'open' | 'settled' | 'kept'; micros: number; tokens: number; tokens_in: number | null; tokens_cached: number | null
  tokens_out: number | null; created_at: number; closed_at: number | null; after_seq: number | null; message_seq: number | null; refused: number | null; finish: string | null; priced: number; model: string; name: string | null
}
const ENDED: Record<string, string> = {
  length: 'The answer was too long and was cut, so nothing in it was done.',
  other: 'The model service ended the answer for a reason that Corpo does not know.',
  sensitive: 'The model service stopped because it sees the content as sensitive.',
  model_context_window_exceeded: 'The history of this task is longer than the model can read.',
}
/** Why the backup goes on. `who` is the provider of the first model. */
const SWITCHED: Record<SwitchReason, (who: string) => string> = {
  credit: who => `No credit at ${who}`, key: who => `${who} did not accept the key`, no_key: who => `The key of ${who} was removed`, missing: who => `${who} does not know the address or the model`,
  busy: who => `${who} gets too many requests`, failing: who => `${who} failed several times`, unreachable: who => `${who} cannot be reached`,
}
/** Where a step stands: after which message, then what comes first at the same place. */
type Placed = { step: Step; seq: number; order: number }

/** At most 20 KB, never cut inside a character. */
export function cutText(text: string, bytes = DETAIL_BYTES): { text: string; cut: boolean } {
  const all = Buffer.from(text, 'utf8')
  if (all.length <= bytes) return { text, cut: false }
  let end = bytes
  while (end > 0 && (all[end]! & 0xc0) === 0x80) end--
  return { text: all.subarray(0, end).toString('utf8'), cut: true }
}

export function oneLine(text: string): string {
  const line = [...text.replace(/\s+/g, ' ').trim()]
  return line.length > LINE_LENGTH ? `${line.slice(0, LINE_LENGTH - 1).join('')}…` : line.join('')
}

function makeStep(kind: StepKind, id: string | number, startedAt: number, rest: Partial<Omit<Step, 'detail'>>, detail: { arguments?: string | null; result?: string | null; error?: string | null } = {}): Step {
  const texts = [detail.arguments, detail.result, detail.error].map(t => t == null ? null : cutText(t))
  return {
    id: `${kind}-${id}`, kind, tool: null, target: null, title: null, state: 'ok', startedAt, endedAt: startedAt, usage: null, model: null, fileVersionId: null, pictures: [], skill: null, backup: null, ...rest,
    detail: { arguments: texts[0]?.text ?? null, result: texts[1]?.text ?? null, error: texts[2]?.text ?? null, cut: texts.some(t => t?.cut) },
  }
}

export function stepsOf(engine: Engine, taskId: string): Step[] {
  const { store } = engine
  const { project_id: projectId } = store.get<{ project_id: string }>('select project_id from task where id=?', taskId)!
  const messages = store.all<MessageRow>('select seq, run_id, kind, body, created_at, failed from message where task_id=? order by seq', taskId)
  const placed: Placed[] = []
  const add = (seq: number, order: number, step: Step) => { placed.push({ step, seq, order }) }

  // A tool result carries the id of its call, and an id is used once in a task.
  const results = new Map<string, { row: MessageRow; content: string }>()
  const bodies = messages.map(row => ({ row, body: JSON.parse(row.body) as ProviderMessage }))
  for (const { row, body } of bodies) if (body.role === 'tool' && body.tool_call_id) results.set(body.tool_call_id, { row, content: body.content ?? '' })

  const switches = store.all<SwitchRow>('select * from model_switch where task_id=? order by id', taskId)
  const backupOf = (w: SwitchRow, back: boolean): Step['backup'] => ({ first: w.from_name, backup: w.to_name, reason: w.reason, rested: w.rested === 1, back })
  /** Those that came before this call. */
  const addSwitches = (beforeSpend: number) => {
    while (switches[0] && switches[0].after_spend < beforeSpend) {
      const w = switches.shift()!
      add(w.after_seq, 1, makeStep('notice', `switch-${w.id}`, w.at, { backup: backupOf(w, false), target: w.rested
        ? `${w.from_name} rests for a while after a failure, so ${w.to_name} does this task.` : `${SWITCHED[w.reason](w.who)}, so ${w.to_name} goes on.` }))
      // After the answer of the owner, before the next call.
      if (w.ended_by === 'again') add(w.ended_seq!, 0.5, makeStep('notice', `back-${w.id}`, w.ended_at!, { backup: backupOf(w, true), target: `You chose "Try again", so ${w.from_name} is asked again.` }))
    }
  }
  for (const s of store.all<SpendRow>('select s.*, m.name from spend s left join model m on m.id=s.model_id where s.task_id=? order by s.id', taskId)) {
    addSwitches(s.id)
    const running = s.state === 'open' && engine.isLive(s.run_id)
    const said = s.message_seq === null ? undefined : bodies.find(m => m.row.seq === s.message_seq)?.body.content
    const unusable = s.finish !== null && s.finish in ENDED && (s.finish !== 'other' || s.message_seq === null)
    const failed = !running && (s.refused !== null || unusable || (s.message_seq === null && s.state !== 'settled'))
    add(s.after_seq ?? 0, 1, makeStep('model', s.id, s.created_at, {
      target: said ? oneLine(said) : null,
      state: running ? 'running' : failed ? 'failed' : 'ok',
      endedAt: s.closed_at,
      model: s.name ?? s.model,
      usage: { tokens: s.tokens, tokensIn: s.tokens_in, tokensCached: s.tokens_cached, tokensOut: s.tokens_out, costMicros: s.micros, measured: s.priced ? 'all' : 'none', reserved: s.state !== 'settled' },
    }, { result: said || null, error: !failed ? null : s.refused === 0 ? 'The model service could not be reached. It cost nothing.' : s.refused !== null ? `The model service refused this call (code ${s.refused}). It cost nothing.` : unusable ? ENDED[s.finish!]! : 'No answer came from the model.' }))
  }

  addSwitches(Infinity)

  const skills = skillsOfTask(store, taskId)
  const goesOn = (runId: string) => store.get(`select 1 from run where id=? and state in ('queued','working')`, runId) !== undefined
  const fileVersion = (path: string, version: number) => store.get<{ id: string }>(
    'select v.id from file_version v join file f on f.id=v.file_id where f.project_id=? and f.path=? and v.version=?', projectId, path, version)?.id ?? null

  for (const { row, body } of bodies) {
    if (row.kind === 'nudge') add(row.seq, 0, makeStep('notice', row.seq, row.created_at, { target: body.content === TOO_LONG || body.content === DESIGNER_TOO_LONG ? 'The answer was too long, so the agent was asked to work in smaller parts.' : body.content === DECIDE ? 'The coordinator answered without a decision, so it was asked again.' : 'The agent answered without handing in its work, so it was asked to go on.' }))
    if (row.kind === 'continue') add(row.seq, 0, makeStep('notice', row.seq, row.created_at, { target: 'The work was interrupted and went on from the last saved step.' }))
    if (row.kind === 'owner') {
      const text = store.get<{ text: string }>('select text from post where task_id=? and delivered_seq=?', taskId, row.seq)?.text ?? ''
      add(row.seq, 0, makeStep('owner', row.seq, row.created_at, { target: oneLine(text) }, { result: text }))
    }
    if (row.kind === 'answer') {
      const said = [ANSWERED, NEITHER].find(start => body.content?.startsWith(start))
      const text = said ? body.content!.slice(said.length) : 'Go on with the work.'
      add(row.seq, 0, makeStep('owner', row.seq, row.created_at, { target: oneLine(text) }, { result: text }))
    }
    if (row.kind !== 'model') continue

    let startedAt = row.created_at
    for (const [i, call] of (body.tool_calls ?? []).entries()) {
      const name = call.function.name
      const result = results.get(call.id)
      const effect = store.get<{ result: string; created_at: number }>('select result, created_at from effect where run_id=? and call_id=?', row.run_id, call.id)
      const live = !result && !effect && engine.isLive(row.run_id)
      const failed = result ? result.row.failed === 1 : !effect && !live
      // Not answered yet: a run that will go on was cut, one that ended never came to this call.
      const text = result?.content ?? effect?.result ?? (live ? null : goesOn(row.run_id) ? CUT : NOT_RUN)
      // A call that was cut or never ran got its note later, so the time of the note is not its end.
      const endedAt = effect?.created_at ?? (result && result.content !== CUT && result.content !== NOT_RUN ? result.row.created_at : null)
      const { target, fileVersionId } = describeCall(name, call.function.arguments, failed ? null : text, fileVersion)
      if (name === OPEN_SKILL) {
        const skill = failed || live ? null : skillOf(call.function.arguments, skills)
        const title = skill && (skill.file === null ? `Opened the skill ${skill.name}, version ${skill.version}` : `Read ${oneLine(skill.file)} of the skill ${skill.name}, version ${skill.version}`)
        add(row.seq, 2 + i, makeStep('tool', `${row.seq}-${i}`, startedAt, { tool: name, target: skill ? null : target, title, skill, state: live ? 'running' : failed ? 'failed' : 'ok', endedAt },
          { arguments: call.function.arguments, result: failed ? null : text, error: failed ? text : null }))
        if (live) break
        startedAt = endedAt ?? startedAt
        continue
      }
      // The call itself is over at once. The look lasts until the pictures are there.
      const look = name === 'look_at_pages' && !failed && !live ? store.get<{ state: string; closed_at: number | null; created_at: number }>('select state, closed_at, created_at from look where run_id=?', row.run_id) : undefined
      if (look && look.state !== 'done') {
        const waits = look.state === 'open' && engine.isLooking()
        add(row.seq, 2 + i, makeStep('tool', `${row.seq}-${i}`, startedAt, { tool: name, target: 'Waits for the page camera', state: waits ? 'running' : look.state === 'open' ? 'ok' : 'failed', endedAt: look.closed_at },
          { arguments: call.function.arguments, error: look.state === 'open' ? null : look.state === 'stopped' ? 'The task was stopped before the pictures came.' : 'No pictures came from the page camera.' }))
        continue
      }
      add(row.seq, 2 + i, makeStep('tool', `${row.seq}-${i}`, startedAt, { tool: name, target, title: failed || live ? null : titleOf(name, text), state: live ? 'running' : failed ? 'failed' : 'ok', endedAt: look ? look.closed_at : endedAt, fileVersionId, pictures: look ? picturesOfRun(store, row.run_id) : [] },
        { arguments: call.function.arguments, result: failed ? null : text, error: failed ? text : null }))
      // Calls run one after the other, so nothing after the running one has started.
      if (live) break
      startedAt = endedAt ?? startedAt
    }
  }

  const questions = store.all<{ id: string; text: string; answer: string | null; choices: string; created_at: number; closed_at: number | null; seq: number }>(
    `select q.id, q.text, q.answer, q.choices, q.created_at, q.closed_at, (select coalesce(max(m.seq),0) from message m join run r on r.id=m.run_id
       where m.task_id=q.task_id and r.rowid<=(select rowid from run where id=q.run_id)) seq
     from question q where q.task_id=? order by q.rowid`, taskId)
  for (const q of questions) {
    const label = (JSON.parse(q.choices) as { id: string; label: string }[]).find(c => c.id === q.answer)?.label
    add(q.seq, 1000, makeStep('question', q.id, q.created_at, { target: oneLine(q.text), endedAt: q.closed_at }, { arguments: q.text, result: label ?? q.answer }))
  }

  for (const e of store.all<{ id: number; at: number; type: string; to: string | null }>(
    `select id, at, type, json_extract(data,'$.to') "to" from event e where task_id=? and (type='task.blocked' or (type='task.state' and json_extract(data,'$.to') in ('done','stopped')
       and not exists(select 1 from event u where u.task_id=e.task_id and u.type='decision.undone' and u.id>e.id))) order by id`, taskId)) {
    if (e.type === 'task.blocked') add(0, 0, makeStep('notice', e.id, e.at, { target: 'A task that this one waits for was stopped, so its files will not come.' }))
    else if (e.to === 'stopped') add(Infinity, 0, makeStep('notice', e.id, e.at, { target: 'You stopped this task.' }))
    else {
      const files = resultFiles(store, taskId)
      const list = files.map(f => `${f.path} version ${f.version}`)
      add(Infinity, 0, makeStep('result', e.id, e.at, { target: oneLine(list.join(', ')) }, { result: list.join('\n') }))
    }
  }

  // The sort keeps the order of adding for equal places.
  return placed.sort((a, b) => a.seq === b.seq ? a.order - b.order : a.seq - b.seq).map(p => p.step)
}

/** Fixed words for the steps of the Designer. */
function titleOf(tool: string, result: string | null): string | null {
  if (tool === 'save_direction') return /^Saved direction [AB]/.exec(result ?? '')?.[0] ?? null
  return tool === 'look_at_pages' ? 'Looked at the pages' : tool === 'show_directions' ? 'Asked you to pick' : null
}

/** Null for one that is always in the instructions: the agent was only told so, and nothing was opened. */
function skillOf(json: string, skills: readonly KeptSkill[]): Step['skill'] {
  const args = Object(JSON.parse(json)) as { name?: unknown; file?: unknown }
  const s = skills.find(x => x.name === args.name)
  const file = typeof args.file === 'string' && args.file !== MAIN ? args.file : null
  return s && (file !== null || s.use === 'fits') ? { id: s.id, name: s.name, version: s.version, file, versionNow: s.versionNow } : null
}

function describeCall(tool: string, json: string, result: string | null, fileVersion: (path: string, version: number) => string | null): { target: string | null; fileVersionId: string | null } {
  let args: { path?: unknown; version?: unknown; query?: unknown; url?: unknown; direction?: unknown; question?: unknown; name?: unknown; addresses?: unknown }
  try { args = Object(JSON.parse(json)) as typeof args } catch { return { target: null, fileVersionId: null } }
  const web = tool === 'web_search' ? args.query : tool === 'web_read' ? args.url : undefined
  if (tool === OPEN_SKILL) return { target: typeof args.name === 'string' ? oneLine(args.name) : null, fileVersionId: null }
  if (typeof web === 'string') return { target: oneLine(web), fileVersionId: null }
  if (tool === 'show_directions' && typeof args.question === 'string') return { target: oneLine(args.question), fileVersionId: null }
  if (tool === 'read_feeds') return { target: Array.isArray(args.addresses) ? `${args.addresses.length} ${args.addresses.length === 1 ? 'feed' : 'feeds'}` : null, fileVersionId: null }
  // Only Corpo knows the file of a brief, so its name comes from the result.
  const brief = tool === 'hand_in_brief' ? /^Handed in "([^"]+)" version (\d+)\.$/.exec(result ?? '') : null
  if (brief) args.path = brief[1]
  if (tool === 'save_direction' && (args.direction === 'A' || args.direction === 'B')) args.path = `design/direction-${args.direction.toLowerCase()}.html`
  if (typeof args.path !== 'string') return { target: null, fileVersionId: null }
  const clean = projectPath(args.path)
  const path = 'path' in clean ? clean.path : args.path
  // read_file without a number does not say which version it got, so none is claimed.
  // After the version, the Designer is told what is missing.
  const saved = tool === 'save_direction' ? /^Saved direction [AB] as "[^"]+" version (\d+)\./.exec(result ?? '')?.[1] : tool === 'write_file' ? / version (\d+)\.$/.exec(result ?? '')?.[1] : tool === 'read_file' ? args.version : brief?.[2]
  const version = saved === undefined ? undefined : Number(saved)
  return {
    target: oneLine(version ? `${path} version ${version}` : path),
    fileVersionId: version && result !== null ? fileVersion(path, version) : null,
  }
}

export const lineOf = ({ detail: _detail, fileVersionId: _fileVersionId, pictures: _pictures, skill: _skill, backup: _backup, ...line }: Step): StepLine => line
