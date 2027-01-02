// Live updates as Server-Sent Events: which event happened and which answers it changes, never any text.
import type { ServerResponse } from 'node:http'
import type { LiveChange, PluginPermission } from '../api-types.ts'
import type { EngineEvent, Store } from '../db/store.ts'
import { installedPlugins, mayAsk } from '../plugins/installed.ts'

export interface LiveOptions {
  store: Store
  isAlive(sessionId: string): boolean
  heartbeatMs?: number
  /** What may wait in memory for one reader before it is dropped. */
  maxWaitingBytes?: number
}

interface Stream { sessionId: string; out: ServerResponse; last: number }

const MAX_GAP = 1000
export const STREAMS_PER_SESSION = 10

/**
 * Home shows the questions, the threads, files, schedules and cost of every project, the limits, the agents and the models.
 * Some need no address of their own in here: a change of an agent or a model always names the questions, and the cost of a
 * call names its project. What is left are skills, plugins and searches, and Home shows nothing of those.
 */
const withHome = (urls: string[]): string[] => urls.some(u => /^\/api\/(questions|limits|projects(\/[^/]+(\/(files|schedules))?)?)$/.test(u)) ? [...urls, '/api/home'] : urls

export class LiveStreams {
  readonly #store: Store
  readonly #isAlive: (sessionId: string) => boolean
  readonly #maxWaiting: number
  readonly #streams = new Set<Stream>()
  readonly #timer: NodeJS.Timeout
  readonly #unsubscribe: () => void

  constructor({ store, isAlive, heartbeatMs = 20_000, maxWaitingBytes = 1_000_000 }: LiveOptions) {
    this.#store = store
    this.#isAlive = isAlive
    this.#maxWaiting = maxWaitingBytes
    this.#timer = setInterval(() => { for (const s of this.#streams) this.#send(s, ': still here\n\n') }, heartbeatMs)
    this.#unsubscribe = store.subscribe(e => {
      if (this.#streams.size === 0) return
      const text = this.#format(e)
      for (const s of this.#streams) this.#event(s, e.id, text)
    })
  }

  get size(): number { return this.#streams.size }

  isFull(sessionId: string): boolean { return [...this.#streams].filter(s => s.sessionId === sessionId).length >= STREAMS_PER_SESSION }

  /** Sends what was missed after the event `after`, then everything new. Without `after` it starts with what comes next. */
  open(sessionId: string, out: ServerResponse, headers: Record<string, string>, after: number | undefined): void {
    out.writeHead(200, { ...headers, 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' })
    const newest = this.#store.lastEventId()
    const stream: Stream = { sessionId, out, last: after ?? newest }
    this.#streams.add(stream)
    out.on('close', () => this.#streams.delete(stream))
    out.on('error', () => this.#streams.delete(stream))
    this.#send(stream, 'retry: 2000\n\n')
    const missed = this.#store.eventsSince(stream.last, MAX_GAP + 1)
    // A number from the future means that the browser knows another database, such as one before a restore.
    if (missed.length > MAX_GAP || stream.last > newest) {
      stream.last = newest
      this.#send(stream, `id: ${newest}\nevent: reset\ndata: {}\n\n`)
      return
    }
    // Nothing can happen in between: this function never waits, so no other code runs until it is done.
    for (const e of missed) this.#event(stream, e.id, this.#format(e))
  }

  /** Ends the streams of these sessions, or all of them. */
  end(sessionIds?: readonly string[]): void {
    for (const s of this.#streams) if (!sessionIds || sessionIds.includes(s.sessionId)) this.#end(s)
  }

  close(): void {
    clearInterval(this.#timer)
    this.#unsubscribe()
    this.end()
  }

  #end(s: Stream): void {
    this.#streams.delete(s)
    s.out.end()
    // A reader that does not take the last bytes must not hold up a shutdown.
    setTimeout(() => s.out.destroy(), 1000).unref()
  }

  #event(s: Stream, id: number, text: string): void {
    if (id <= s.last) return
    s.last = id
    this.#send(s, text)
  }

  #send(s: Stream, text: string): void {
    if (!this.#streams.has(s)) return
    if (!this.#isAlive(s.sessionId)) return this.#end(s)
    s.out.write(text)
    if (s.out.writableLength <= this.#maxWaiting) return
    // Too slow. It comes back with the last id it got and misses nothing.
    this.#streams.delete(s)
    s.out.destroy()
  }

  #format(e: EngineEvent): string {
    const threadId = typeof e.data.thread === 'string' ? e.data.thread
      : e.taskId ? this.#store.get<{ id: string }>('select thread_id id from task where id=?', e.taskId)?.id ?? null : null
    const change: LiveChange = {
      id: String(e.id), at: e.at, type: e.type, projectId: e.projectId, threadId, taskId: e.taskId, runId: e.runId,
      changed: withHome(this.#changed(e, threadId)),
    }
    return `id: ${e.id}\nevent: change\ndata: ${JSON.stringify(change)}\n\n`
  }

  /** Kept here, next to the answers it is about, so the web app does not have to know what each event touches. */
  #changed(e: EngineEvent, threadId: string | null): string[] {
    const project = e.projectId ? [`/api/projects/${e.projectId}`] : []
    const thread = threadId ? [`/api/threads/${threadId}`] : []
    // The requests show the state of their tasks, and the posts that belong to them.
    const requests = project.map(p => `${p}/requests`)
    const [kind] = e.type.split('.')
    const ids = (sql: string) => this.#store.all<{ id: string }>(sql).map(x => x.id)
    /** What the company shows of the agent of this task, or of every agent. */
    const agent = e.taskId ? ['/api/agents', ...this.#store.all<{ id: string }>('select agent_id id from task where id=?', e.taskId).map(a => `/api/agents/${a.id}`)] : []
    const allAgents = () => ['/api/agents', ...ids('select id from agent').map(id => `/api/agents/${id}`)]
    const skills = () => ['/api/skills', ...ids('select id from skill where removed_at is null').map(id => `/api/skills/${id}`)]
    // The schedules show the state, the time and the cost of their tasks.
    const schedules = e.taskId && this.#store.get('select 1 from schedule_run where task_id=?', e.taskId) ? project.map(p => `${p}/schedules`) : []
    /** What the page of a plugin got with this permission. */
    const pluginData = (permission: PluginPermission) => installedPlugins(this.#store).filter(p => mayAsk(p, permission)).map(p => `/api/plugins/${p.id}/data`)
    /** What is shown before the install: the texts of the skills in each waiting package, next to those of the owner. */
    const packages = () => ids('select id from package').map(id => `/api/packages/${id}/skills`)
    const allSchedules = () => ids('select distinct project_id id from schedule where removed_at is null').map(id => `/api/projects/${id}/schedules`)
    if (kind === 'schedule') return ['/api/questions', ...project.map(p => `${p}/schedules`), ...pluginData('schedules.read')]
    if (kind === 'skill') {
      const mine = ['/api/skills', `/api/skills/${String(e.data.skill)}`]
      if (e.type === 'skill.opened') return [...mine, ...thread]
      // A plugin sees the schedules of the agents that use its skills.
      if (e.type === 'skill.use') return [...mine, '/api/agents', `/api/agents/${String(e.data.agent)}`, ...pluginData('schedules.read')]
      // A thread says whether there is a newer version of its skills now.
      const threads = this.#store.all<{ id: string }>('select distinct t.thread_id id from task_skill k join skill_version v on v.id=k.skill_version_id join task t on t.id=k.task_id where v.skill_id=?', String(e.data.skill))
      return [...mine, ...allAgents(), ...threads.map(t => `/api/threads/${t.id}`), '/api/plugins', '/api/catalogue', ...packages(), ...pluginData('schedules.read')]
    }
    if (kind === 'session') return ['/api/sessions']
    if (kind === 'key') return ['/api/keys', '/api/plugins']
    // The name of an agent and the name and the price of its model are on every page that shows it.
    if (kind === 'provider' || kind === 'model' || kind === 'agent') {
      return [...new Set([...allAgents(), ...(kind === 'agent' ? [`/api/agents/${String(e.data.agent)}`, '/api/plugins', ...skills(), ...pluginData('schedules.read')] : [])]), '/api/models', '/api/spend', '/api/limits', '/api/questions', ...ids('select id from project').map(id => `/api/projects/${id}`),
        ...ids('select id from project').flatMap(id => [`/api/projects/${id}/requests`, `/api/projects/${id}/files`]),
        ...ids('select question_id id from decision').map(id => `/api/decisions/${id}`), ...allSchedules(),
        ...ids('select id from project').map(id => `/api/projects/${id}/posts`), ...ids('select id from thread where hidden=0').map(id => `/api/threads/${id}`)]
    }
    if (kind === 'containers') return ['/api/containers', ...(e.type === 'containers.changed' ? ['/api/plugins'] : [])]
    // The call itself comes with its messages.
    if (e.type === 'plugin.called') return thread
    if (e.type === 'plugin.tried' || e.type === 'plugin.trouble') return ['/api/plugins']
    if (e.type === 'plugin.service') return ['/api/plugins', '/api/spend']
    if (e.type === 'plugin.access') return ['/api/plugins', '/api/agents', `/api/agents/${String(e.data.agent)}`]
    // What is installed goes on while a package waits, so its page is not named.
    if (kind === 'package') return ['/api/plugins', '/api/catalogue', `/api/packages/${String(e.data.plugin)}/skills`]
    if (kind === 'plugin') return ['/api/plugins', '/api/catalogue', `/api/packages/${String(e.data.plugin)}/skills`, ...packages(), ...skills(), ...allAgents(), `/api/plugins/${String(e.data.plugin)}/page`, `/api/plugins/${String(e.data.plugin)}/data`]
    if (kind === 'limits') return ['/api/limits', '/api/spend', ...allAgents(), ...skills(), ...allSchedules()]
    if (kind === 'web') return ['/api/spend']
    if (kind === 'brief') return [...project.map(p => `${p}/briefs`), `/api/briefs/${String(e.data.brief)}`, ...pluginData('briefs.read')]
    if (kind === 'post') {
      const isChat = e.projectId && this.#store.get('select 1 from project where id=? and chat_thread_id=?', e.projectId, threadId)
      return isChat ? [...project.map(p => `${p}/posts`), ...requests, ...thread] : thread
    }
    if (kind === 'file') return [...project, ...project.map(p => `${p}/files`), ...thread]
    if (kind === 'effect') return [...project, ...thread]
    if (kind === 'message' || kind === 'run') return [...project, ...thread, ...agent, ...schedules]
    if (kind === 'spend') return [...project, ...thread, ...agent, '/api/spend', '/api/limits', ...schedules]
    if (kind === 'request') {
      // Whether a pick can still be undone depends on what the coordinator decided after it.
      const picks = this.#store.all<{ id: string }>('select d.question_id id from decision d join task t on t.id=d.task_id where t.request_id=?', String(e.data.request)).map(d => `/api/decisions/${d.id}`)
      return [...requests, ...project.map(p => `${p}/posts`), ...picks]
    }
    // The page of a decision shows the state of its task and of the tasks that wait for the pick.
    const decisions = e.taskId ? this.#store.all<{ id: string }>(
      'select question_id id from decision where task_id=? union select d.question_id from decision d join task_input i on i.from_task_id=d.task_id where i.task_id=?', e.taskId, e.taskId).map(d => `/api/decisions/${d.id}`) : []
    if (e.type === 'task.state') {
      // The threads that wait for this task show its state too.
      const waiting = this.#store.all<{ id: string }>(
        'select distinct t.thread_id id from task_input i join task t on t.id=i.task_id where i.from_task_id=? order by 1', e.taskId).map(t => `/api/threads/${t.id}`)
      // A routing task that is stopped leaves its posts unread.
      const chat = this.#store.all<{ project: string; chat: string }>('select p.id project, p.chat_thread_id chat from task t join project p on p.id=t.project_id where t.id=? and t.routing=1', e.taskId)
        .flatMap(p => [`/api/projects/${p.project}/posts`, `/api/threads/${p.chat}`])
      return ['/api/projects', '/api/questions', ...project, ...requests, ...project.map(p => `${p}/files`), ...thread, ...waiting, ...chat, ...decisions, ...agent, ...schedules, ...(schedules.length ? pluginData('schedules.read') : [])]
    }
    if (kind === 'decision') return ['/api/projects', '/api/questions', ...project, ...requests, ...project.map(p => `${p}/files`), ...thread, ...decisions]
    return ['/api/projects', '/api/questions', ...project, ...requests, ...thread, ...decisions, ...agent, ...schedules]
  }
}
