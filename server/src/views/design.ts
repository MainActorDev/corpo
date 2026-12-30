// The two directions of the Designer as the owner sees them, and all files of a project.
import type { AgentInfo, DecisionAnswer, DecisionInfo, DirectionInfo, FilesAnswer, PictureInfo, ProjectFile, TaskState, VersionInfo } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { canUndo, type DecisionRow } from '../engine/decision.ts'
import { directionOf } from '../engine/designer.ts'
import type { Engine } from '../engine/engine.ts'
import { OwnerError } from '../engine/errors.ts'
import { PICK_OF_VERSION } from '../engine/results.ts'
import { agentOf, taskInfo, taskOf } from './tasks.ts'

const PICTURE = `select p.id, p.file_version_id versionId, d.letter, p.view, p.width, p.height from picture p join direction d on d.file_version_id=p.file_version_id`
const IN_ORDER = `order by d.letter, p.view='phone'`

/** Of the look that ended this run. */
export const picturesOfRun = (store: Store, runId: string): PictureInfo[] =>
  store.all<PictureInfo>(`${PICTURE} join look l on l.id=p.look_id where l.run_id=? ${IN_ORDER}`, runId)

function direction(store: Store, versionId: string): DirectionInfo {
  const { sha256: _sha256, ...d } = directionOf(store, versionId)!
  return {
    ...d,
    untrusted: store.get('select 1 from file_version where id=? and untrusted=1', versionId) !== undefined,
    // The newest look that shows this version.
    pictures: store.all<PictureInfo>(`${PICTURE} where p.file_version_id=? and p.look_id=(select look_id from picture where file_version_id=? order by rowid desc limit 1) ${IN_ORDER}`, versionId, versionId),
  }
}

function infoOf(store: Store, d: DecisionRow): DecisionInfo {
  const answer = store.get<{ pick: 'A' | 'B' | 'neither'; feedback: string | null; at: number }>(
    'select answer pick, feedback, at from decision_answer where question_id=? and undone_at is null order by id desc limit 1', d.question_id)
  return { id: d.question_id, round: d.round, directions: [direction(store, d.version_a), direction(store, d.version_b)], looked: d.looked === 1, answer: answer ?? null, canUndo: canUndo(store, d) }
}

export function decisionOf(store: Store, questionId: string): DecisionInfo | null {
  const d = store.get<DecisionRow>('select * from decision where question_id=?', questionId)
  return d ? infoOf(store, d) : null
}

export function designPages(engine: Engine) {
  const { store } = engine
  return {
    decision: (id: string): DecisionAnswer => store.read(() => {
      const d = store.get<DecisionRow>('select * from decision where question_id=?', id)
      if (!d) throw new OwnerError('not_found', 'There is no such decision.')
      const q = store.get<{ text: string; created_at: number; closed_at: number | null }>('select text, created_at, closed_at from question where id=?', id)!
      const task = taskOf(store, d.task_id)
      return {
        decision: infoOf(store, d), text: q.text, open: q.closed_at === null, askedAt: q.created_at,
        project: store.get<{ id: string; name: string }>('select id, name from project where id=?', task.project_id)!,
        thread: store.get<{ id: string; title: string }>('select id, title from thread where id=?', task.thread_id)!,
        task: taskInfo(engine, task),
        earlier: store.all<DecisionRow>('select * from decision where task_id=? and round<? order by round', d.task_id, d.round).map(e => infoOf(store, e)),
        undone: store.all<{ pick: 'A' | 'B'; at: number; undoneAt: number }>('select answer pick, at, undone_at undoneAt from decision_answer where question_id=? and undone_at is not null order by id', id),
        next: store.all<{ taskId: string; threadId: string; title: string; state: TaskState; agent_id: string; received: number }>(
          `select t.id taskId, t.thread_id threadId, t.title, t.state, t.agent_id, i.arrived_at is not null received from task_input i join task t on t.id=i.task_id
           where i.from_task_id=? and i.file_version_id is null order by t.rowid`, d.task_id).map(({ agent_id, ...n }) => ({ ...n, agent: agentOf(store, agent_id), received: n.received === 1 })),
      }
    }),

    files: (projectId: string): FilesAnswer => store.read(() => {
      if (!store.get('select 1 from project where id=?', projectId)) throw new OwnerError('not_found', 'There is no such project.')
      type Row = Omit<VersionInfo, 'untrusted' | 'agent' | 'direction'> & { path: string; untrusted: number; agent_id: string; letter: 'A' | 'B' | null; name: string; line: string; pick: NonNullable<VersionInfo['direction']>['pick'] }
      const agents = new Map<string, AgentInfo>()
      const files = new Map<string, ProjectFile>()
      for (const { path, untrusted, agent_id, letter, name, line, pick, ...v } of store.all<Row>(
        `select f.path, v.id versionId, v.version, v.size, v.lines, v.created_at createdAt, v.untrusted, k.agent_id, k.id taskId, k.state taskState, h.id threadId, h.title threadTitle,
           d.letter, d.name, d.line, ${PICK_OF_VERSION} pick
         from file f join file_version v on v.file_id=f.id join task k on k.id=v.task_id join thread h on h.id=k.thread_id left join direction d on d.file_version_id=v.id
         where f.project_id=? order by f.path, v.version`, projectId)) {
        const agent = agents.get(agent_id) ?? agentOf(store, agent_id)
        agents.set(agent_id, agent)
        const file = files.get(path) ?? { path, versions: [] }
        files.set(path, file)
        file.versions.push({ ...v, untrusted: untrusted === 1, agent, direction: letter ? { letter, name, line, pick } : null })
      }
      return { files: [...files.values()] }
    }),
  }
}
