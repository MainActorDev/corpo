// What each page of the web app shows, read from the database at one moment.
import type {
  AgentInfo, FileInfo, InputInfo, PostInfo, PostsAnswer, ProjectAnswer, ProjectLine, ProjectsAnswer, QuestionInfo, QuestionsAnswer, TaskInfo, TaskState, ThreadAnswer, ThreadLine,
} from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { OwnerError } from '../engine/errors.ts'
import { measuredInTask, used } from '../engine/limits.ts'
import { getTask, type Task } from '../engine/state.ts'
import { MODEL_OF_AGENT } from '../models/store.ts'
import { unpricedAgent } from './settings.ts'
import { lineOf, stepsOf } from './steps.ts'

/** SQLite has no yes and no. */
type Row<T extends FileInfo> = Omit<T, 'untrusted'> & { untrusted: number }
const marked = <T extends { untrusted: number }>(f: T) => ({ ...f, untrusted: f.untrusted === 1 })

interface ProjectRow { id: string; name: string; goal: string; created_at: number; chat_thread_id: string }
interface ThreadRow { id: string; project_id: string; title: string; created_at: number }

const missing = (what: string) => new OwnerError('not_found', `There is no such ${what}.`)

export function pages(engine: Engine) {
  const { store } = engine

  const project = (id: string): ProjectRow => {
    const row = store.get<ProjectRow>('select * from project where id=?', id)
    if (!row) throw missing('project')
    return row
  }
  const agentOf = (id: string): AgentInfo => store.get<AgentInfo>(`select a.id, a.name, ${MODEL_OF_AGENT} model from agent a where a.id=?`, id)!
  const taskIn = (threadId: string) => store.get<Task & { created_at: number; updated_at: number }>('select * from task where thread_id=?', threadId)

  function taskInfo(t: Task & { created_at: number; updated_at: number }): TaskInfo {
    const { ms, tokens, micros } = used(store, t.id)
    const run = store.get<{ id: string; marked_at: number | null }>(`select id, marked_at from run where task_id=? and state='working'`, t.id)
    return {
      id: t.id, threadId: t.thread_id, title: t.title, state: t.state, agent: agentOf(t.agent_id),
      waitsFor: store.all<{ taskId: string; threadId: string; title: string; state: TaskState; arrived: number }>(
        `select f.id taskId, f.thread_id threadId, f.title, f.state, i.arrived_at is not null arrived
         from task_input i join task f on f.id=i.from_task_id where i.task_id=? and i.file_version_id is null order by i.rowid`, t.id).map(w => ({ ...w, arrived: w.arrived === 1 })),
      used: { ms, tokens, costMicros: micros, measured: measuredInTask(store, t.id, unpricedAgent(store, t.agent_id)) },
      limit: { ms: t.limit_ms, tokens: t.limit_tokens, costMicros: t.limit_micros },
      runningSince: run && engine.isLive(run.id) ? run.marked_at : null,
      createdAt: t.created_at, updatedAt: t.updated_at,
    }
  }

  function threadLine(row: ThreadRow): ThreadLine {
    const task = taskIn(row.id)
    const info = task ? taskInfo(task) : null
    const running = info?.runningSince != null ? stepsOf(engine, info.id).findLast(s => s.state === 'running') : undefined
    return { id: row.id, title: row.title, createdAt: row.created_at, task: info, currentStep: running ? lineOf(running) : null }
  }

  /** Every version this task saved, oldest first. */
  const filesIn = (taskId: string): FileInfo[] => store.all<Row<FileInfo>>(
    `select v.id versionId, f.path, v.version, v.size, v.created_at createdAt, v.untrusted from file_version v join file f on f.id=v.file_id
     where v.task_id=? order by v.rowid`, taskId).map(marked)

  function finishedOf(taskId: string): PostInfo['finished'] {
    const t = getTask(store, taskId)
    const all = filesIn(taskId)
    return { taskId, threadId: t.thread_id, title: t.title, files: all.filter((f, i) => !all.slice(i + 1).some(x => x.path === f.path)) }
  }

  const postsIn = (threadId: string): PostInfo[] =>
    store.all<{ id: string; author: 'owner' | 'agent'; agent_id: string | null; text: string; created_at: number; delivery: PostInfo['delivery']; about_task_id: string | null }>(
      `select p.id, p.author, p.agent_id, p.text, p.created_at, p.about_task_id,
         case when p.delivered_seq is not null then 'delivered' when p.unrouted=1 then 'waiting' when t.state not in ('done','stopped') then 'waiting' else 'none' end delivery
       from post p left join task t on t.id=p.task_id where p.thread_id=? order by p.created_at, p.rowid`, threadId)
      .map(p => ({ id: p.id, author: p.author, agent: p.agent_id ? agentOf(p.agent_id) : null, text: p.text, createdAt: p.created_at, delivery: p.delivery, finished: p.about_task_id ? finishedOf(p.about_task_id) : null }))

  function questions(taskId?: string): QuestionInfo[] {
    return engine.openQuestions().filter(q => taskId === undefined || q.taskId === taskId).map(q => {
      const t = store.get<{ threadId: string; threadTitle: string; projectId: string; projectName: string; agent: string }>(
        `select case when h.hidden=1 then p.chat_thread_id else h.id end threadId, h.title threadTitle, p.id projectId, p.name projectName, t.agent_id agent
         from task t join thread h on h.id=t.thread_id join project p on p.id=t.project_id where t.id=?`, q.taskId)!
      return { ...q, ...t, agent: agentOf(t.agent) }
    })
  }

  function coordinatorIn(projectId: string): ProjectAnswer['coordinator'] {
    const t = store.get<Task & { created_at: number; updated_at: number }>(`select * from task where project_id=? and routing=1 and state not in ('done','stopped')`, projectId)
    return t ? { taskId: t.id, state: t.state, runningSince: taskInfo(t).runningSince, question: questions(t.id)[0] ?? null } : null
  }

  return {
    projects: (): ProjectsAnswer => store.read(() => ({
      projects: store.all<ProjectRow>('select * from project order by created_at, rowid').map((p): ProjectLine => {
        const tasks: Record<TaskState, number> = { waiting: 0, queued: 0, working: 0, needs_you: 0, stopped: 0, done: 0 }
        for (const { state, n } of store.all<{ state: TaskState; n: number }>('select state, count(*) n from task where project_id=? and routing=0 group by state', p.id)) tasks[state] = n
        const { n } = store.get<{ n: number }>('select count(*) n from question q join task t on t.id=q.task_id where q.closed_at is null and t.project_id=?', p.id)!
        return { id: p.id, name: p.name, goal: p.goal, createdAt: p.created_at, chatThreadId: p.chat_thread_id, tasks, openQuestions: n }
      }),
    })),

    project: (id: string): ProjectAnswer => store.read(() => {
      const p = project(id)
      return {
        project: { id: p.id, name: p.name, goal: p.goal, createdAt: p.created_at, chatThreadId: p.chat_thread_id },
        threads: store.all<ThreadRow>('select * from thread where project_id=? and id<>? and hidden=0 order by created_at, rowid', p.id, p.chat_thread_id).map(threadLine),
        coordinator: coordinatorIn(id),
      }
    }),

    projectPosts: (id: string): PostsAnswer => store.read(() => {
      const threadId = project(id).chat_thread_id
      return { threadId, posts: postsIn(threadId) }
    }),

    thread: (id: string): ThreadAnswer => store.read(() => {
      const row = store.get<ThreadRow>('select * from thread where id=?', id)
      if (!row) throw missing('thread')
      const p = project(row.project_id)
      const task = taskIn(id)
      return {
        project: { id: p.id, name: p.name },
        thread: { id: row.id, title: row.title, createdAt: row.created_at, isProjectChat: p.chat_thread_id === row.id },
        task: task ? { ...taskInfo(task), instructions: task.instructions } : null,
        inputs: task ? store.all<Row<InputInfo>>(
          `select v.id versionId, f.path, v.version, v.size, v.created_at createdAt, v.untrusted, i.from_task_id fromTaskId, t.thread_id fromThreadId, i.arrived_at arrivedAt
           from task_input i join file_version v on v.id=i.file_version_id join file f on f.id=v.file_id join task t on t.id=i.from_task_id
           where i.task_id=? order by f.path, v.version`, task.id).map(marked) : [],
        files: task ? filesIn(task.id) : [],
        posts: postsIn(id),
        question: task ? questions(task.id)[0] ?? null : null,
        steps: task ? stepsOf(engine, task.id) : [],
      }
    }),

    questions: (): QuestionsAnswer => store.read(() => ({ questions: questions() })),
  }
}

export type Pages = ReturnType<typeof pages>
