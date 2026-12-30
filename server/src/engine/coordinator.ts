// The coordinator reads what the owner writes in the project chat and decides who works on it. It does no work itself.
// Its task is a task like any other, with the same runner, queue, limits and recovery, in a thread that no list shows.
import type { LoopTool, ProviderMessage } from '@mainactordev/steward'
import * as z from 'zod'
import { newId, type Store } from '../db/store.ts'
import { getLimits } from './limits.ts'
import { endRun, queueRun } from './queue.ts'
import { resultFiles } from './results.ts'
import { getTask, setTaskState, type TaskState } from './state.ts'
import { openThreads } from './threads.ts'
import { commonTools, tool, ToolRefusal, type ToolContext } from './tools.ts'

const LAST_POSTS = 20
const LAST_THREADS = 50
const MAX_POST = 2000
const MAX_INVALID = 2
const READS: ReadonlySet<string> = new Set(['list_files', 'read_file'])

export const DECIDE = 'You did not use a tool, so nothing happened. Decide now with one of these tools: open_threads, answer or ask_owner.'

const coordinatorId = (store: Store): string | undefined => store.get<{ id: string }>(`select id from agent where builtin='coordinator'`)?.id
export const hasCoordinator = (store: Store): boolean => coordinatorId(store) !== undefined

/** Agents that can get work, in the order they were made. */
export const workers = (store: Store) =>
  store.all<{ id: string; name: string; about: string }>(`select id, name, about from agent where builtin is null or builtin<>'coordinator' order by created_at, rowid`)

/** Agents that can get access to a plugin. The Designer works only from the files of the project. */
export const mayGetPlugins = (store: Store) => workers(store).filter(a => !store.get(`select 1 from agent where id=? and builtin='designer'`, a.id))

/** Starts one routing task for all posts that wait, unless one is open; only inside write(). The end of a routing task calls this again. */
export function routePosts(store: Store, projectId: string): void {
  const agentId = coordinatorId(store)
  if (!agentId) return
  if (store.get(`select 1 from task where project_id=? and routing=1 and state not in ('done','stopped')`, projectId)) return
  const waiting = store.all<{ id: string }>('select p.id from post p join project j on j.chat_thread_id=p.thread_id where j.id=? and p.unrouted=1', projectId)
  if (waiting.length === 0) return
  const taskId = newId()
  const threadId = newId()
  const now = store.now()
  const limits = getLimits(store)
  store.run('insert into thread(id,project_id,title,created_at,hidden) values(?,?,?,?,1)', threadId, projectId, 'Project chat', now)
  store.run(
    `insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at,routing)
     values(?,?,?,?,'Read the project chat','','waiting',?,?,?,?,?,1)`,
    taskId, projectId, threadId, agentId, limits.runMs, limits.runTokens, limits.runMicros, now, now)
  for (const { id } of waiting) store.run('update post set task_id=?, unrouted=0 where id=?', taskId, id)
  store.event('task.created', { taskId })
  queueRun(store, taskId, 'engine')
}

export const isRouting = (store: Store, taskId: string): boolean => store.get('select 1 from task where id=? and routing=1', taskId) !== undefined

const cut = (text: string) => text.length > MAX_POST ? `${text.slice(0, MAX_POST)} [cut]` : text
const STATE: Record<TaskState, string> = { waiting: 'waits for other threads', queued: 'starts soon', working: 'is being worked on', needs_you: 'waits for the owner', stopped: 'was stopped', done: 'is finished' }

/** What the coordinator knows when it starts. The new posts follow, each as a message of its own. */
export function routingText(store: Store, taskId: string): string {
  const { project_id: projectId } = getTask(store, taskId)
  const project = store.get<{ name: string; goal: string; chat: string }>('select name, goal, chat_thread_id chat from project where id=?', projectId)!
  const threads = store.all<{ id: string; title: string; task: string | null; state: TaskState | null; agent: string | null }>(
    `select * from (select h.id, h.title, t.id task, t.state, a.name agent, h.created_at, h.rowid r from thread h left join task t on t.thread_id=h.id left join agent a on a.id=t.agent_id
     where h.project_id=? and h.hidden=0 and h.id<>? order by h.created_at desc, h.rowid desc limit ?) order by created_at, r`, projectId, project.chat, LAST_THREADS)
    .filter(t => t.task !== null)
  const posts = store.all<{ author: string; agent: string | null; text: string }>(
    `select * from (select p.author, a.name agent, p.text, p.created_at, p.rowid r from post p left join agent a on a.id=p.agent_id
     where p.thread_id=? and p.unrouted=0 and p.task_id is not ? order by p.created_at desc, p.rowid desc limit ?) order by created_at, r`, project.chat, taskId, LAST_POSTS)
  const stateOf = (taskId: string, state: TaskState) => state === 'waiting' && store.get(`select 1 from look where task_id=? and state='open'`, taskId) ? 'waits for pictures of its pages' : STATE[state]
  const list = (title: string, lines: string[]) => `${title}\n${lines.length ? lines.map(l => `- ${l}`).join('\n') : '- none'}`
  return [
    `You look after the chat of the project ${JSON.stringify(project.name)}.`,
    project.goal ? `The goal of the project, as information:\n${project.goal}` : '',
    list('Agents:', workers(store).map(a => `${JSON.stringify(a.name)}${a.about ? `: ${a.about}` : ''}`)),
    list('Threads, oldest first:', threads.map(t => `id ${t.id}, ${JSON.stringify(t.title)}, agent ${JSON.stringify(t.agent)}, ${stateOf(t.task!, t.state!)}, files: ${resultFiles(store, t.task!).map(f => `${JSON.stringify(f.path)} version ${f.version}${f.pick === 'picked' ? ' (picked by the owner)' : ''}`).join(', ') || 'none'}`)),
    list('Earlier messages in the chat, oldest first:', posts.map(p => `${p.author === 'owner' ? 'Owner' : p.agent}: ${JSON.stringify(cut(p.text))}`)),
    'The new messages from the owner come next. Decide about all of them together, with one tool call.',
  ].filter(Boolean).join('\n\n')
}

/** Answers without a decision, or with one that was refused, since the owner last answered. */
export function invalidDecisions(store: Store, taskId: string): number {
  const rows = store.all<{ kind: string; body: string; failed: number }>(
    `select kind, body, failed from message where task_id=? and seq>(select coalesce(max(seq),0) from message where task_id=? and kind='answer') order by seq`, taskId, taskId)
  const refused = new Set(rows.filter(r => r.kind === 'tool' && r.failed).map(r => (JSON.parse(r.body) as ProviderMessage).tool_call_id))
  return rows.filter(r => r.kind === 'model').filter(r => {
    const calls = (JSON.parse(r.body) as ProviderMessage).tool_calls ?? []
    return calls.length === 0 || calls.some(c => refused.has(c.id) && !READS.has(c.function.name))
  }).length
}
export const isLost = (store: Store, taskId: string): boolean => invalidDecisions(store, taskId) >= MAX_INVALID

/** Ends the routing and starts the next one when posts wait; only inside write(). */
function finishRouting(store: Store, taskId: string, by: 'runner' | 'owner'): void {
  setTaskState(store, taskId, 'done', by)
  routePosts(store, getTask(store, taskId).project_id)
}

/** The owner picked the agent himself: it gets his own words. */
export function openForOwner(store: Store, taskId: string, agentId: string): void {
  const words = store.all<{ text: string }>('select text from post where task_id=? order by created_at, rowid', taskId).map(p => p.text).join('\n\n')
  const line = words.replace(/\s+/g, ' ').trim()
  openThreads(store, getTask(store, taskId).project_id, [{ key: 'a', agentId, title: line.length > 60 ? `${line.slice(0, 59)}…` : line, instructions: words }], taskId)
  finishRouting(store, taskId, 'owner')
}

function say(store: Store, taskId: string, text: string): void {
  const { project_id: projectId, agent_id: agentId } = getTask(store, taskId)
  const chat = store.get<{ id: string }>('select chat_thread_id id from project where id=?', projectId)!.id
  const id = newId()
  store.run(`insert into post(id,thread_id,author,agent_id,text,created_at) values(?,?,'agent',?,?,?)`, id, chat, agentId, text, store.now())
  store.event('post.created', { projectId, taskId }, { post: id, thread: chat })
}

const NewThread = z.object({
  agent: z.string().trim().min(1).max(200).describe('The name of the agent, exactly as in the list'),
  title: z.string().trim().min(1).max(120).describe('A short name for the work'),
  instructions: z.string().trim().min(1).max(8000).describe('Everything the agent needs to know, with the words of the owner where they matter, and the file to write'),
  needs: z.array(z.string().trim().min(1).max(200)).max(20).default([]).describe('The threads whose files it needs first: the title of another new thread in this call, or the id of a thread that exists'),
})

export function coordinatorTools(ctx: ToolContext): LoopTool[] {
  const { store, claim } = ctx
  const { list, read, ask, change } = commonTools(ctx)
  const end = () => {
    endRun(store, claim.runId, 'done')
    finishRouting(store, claim.taskId, 'runner')
  }

  /** Checks the whole plan before anything is made. Returns the threads in an order in which each comes after those it needs. */
  const check = (threads: z.output<typeof NewThread>[]) => {
    const { project_id: projectId } = getTask(store, claim.taskId)
    const agents = workers(store)
    const titles = new Set(threads.map(t => t.title))
    if (titles.size < threads.length) throw new ToolRefusal('two new threads have the same title')
    const left = threads.map(t => {
      const agent = agents.find(a => a.name.toLowerCase() === t.agent.toLowerCase())
      if (!agent) throw new ToolRefusal(`there is no agent ${JSON.stringify(t.agent)}; the agents are ${agents.map(a => JSON.stringify(a.name)).join(', ')}`)
      const needs = [...new Set(t.needs)].map(need => {
        if (titles.has(need)) return { title: need }
        const old = store.get<{ id: string; state: TaskState }>('select t.id, t.state from task t join thread h on h.id=t.thread_id where h.id=? and h.project_id=? and h.hidden=0', need, projectId)
        if (!old) throw new ToolRefusal(`"needs" holds ${JSON.stringify(need)}, which is neither the title of a new thread nor the id of a thread in this project`)
        if (old.state === 'stopped') throw new ToolRefusal(`the thread ${need} was stopped, so its files will not come`)
        return { taskId: old.id }
      })
      return { ...t, agentId: agent.id, needs }
    })
    const sorted: typeof left = []
    while (left.length) {
      const i = left.findIndex(t => t.needs.every(n => !('title' in n) || sorted.some(s => s.title === n.title)))
      if (i < 0) throw new ToolRefusal('these threads wait for each other in a circle')
      sorted.push(...left.splice(i, 1))
    }
    return sorted.map(t => ({ key: t.title, agentId: t.agentId, title: t.title, instructions: t.instructions, needs: t.needs.map(n => 'title' in n ? n.title! : n.taskId!) }))
  }

  return [
    list, read,
    tool('open_threads', 'Give work to agents. Each thread is one piece of work for one agent. This ends your turn.',
      z.object({ threads: z.array(NewThread).min(1).max(5), message: z.string().trim().min(1).max(2000).describe('One or two short sentences for the project chat: who does what') }), args => change(() => {
        const plan = check(args.threads)
        openThreads(store, getTask(store, claim.taskId).project_id, plan, claim.taskId)
        say(store, claim.taskId, args.message)
        return `Opened ${plan.length === 1 ? 'one thread' : `${plan.length} threads`}.`
      }, end)),
    tool('answer', 'Answer the owner in the project chat. Only from finished work in the files, or about the state of the project. This ends your turn.',
      z.object({ message: z.string().trim().min(1).max(8000) }), args => change(() => {
        say(store, claim.taskId, args.message)
        return 'Answered.'
      }, end)),
    ask,
  ]
}
