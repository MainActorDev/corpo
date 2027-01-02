// The tools of plugins while agents work: which ones an agent gets, one container for each plugin and run, and every limit around it.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { mcpTools, McpToolsError, type LoopTool, type McpTools } from '@mainactordev/steward'
import type { PluginProblemNote, TryPluginAnswer } from '../../api-types.ts'
import { isStorageError, type Store } from '../../db/store.ts'
import { isOwn, mustOwn } from '../../engine/queue.ts'
import { ToolRefusal, type ToolContext } from '../../engine/tools.ts'
import { markUntrusted, wrapUntrusted } from '../../engine/untrusted.ts'
import { mayUse } from '../access.ts'
import { checksumOf, readFolder, type PluginFile } from '../folder.ts'
import { installedPlugin, installedPlugins, type Installed } from '../installed.ts'
import { visible } from '../web/html.ts'
import { LIMITS, runArgs } from './box.ts'
import { openContainers } from './containers.ts'
import { dockerEnv, type Docker } from './docker.ts'
import { REPORT, STOP, type GuardPlan, type Report } from './guard.ts'
import { fullName } from './names.ts'
import { WHY_NOT } from './schema.ts'

const GUARD = fileURLToPath(new URL('./guard-main.ts', import.meta.url))
/** No timer of Steward may start a program again. Corpo does it itself when the next call comes. */
const NEVER = 2 ** 31 - 1
/** Of one plugin in Steward. The names for the model are made here. */
const SERVER = 'tool'
const LAST_WORD_MS = 10_000
const ANY_FORM = { type: 'object', properties: {}, additionalProperties: true }

/** Why a tool did not answer. The words go to the agent and to the owner. */
class NotRun extends Error {}
const TEXT = {
  slowStart: `The program of this tool was not ready after ${LIMITS.startMs / 1000} seconds, so it was ended.`,
  slow: `The tool took longer than ${LIMITS.callMs / 1000} seconds, so it was ended.`,
  exit: 'The program of this tool ended by itself, before it answered.',
  memory: 'The program of this tool was ended, most likely because it used more memory than it may have.',
  docker: 'Docker could not start the container of this tool.',
  wrong: 'The program of this tool answered with something that Corpo cannot read.',
  large: 'The tool sent more than Corpo takes in one answer, so it was ended. Ask it for less.',
  changed: 'The program offers this tool in another form than before, so it was not called.',
  gone: 'The program of this tool does not offer it.',
  starts: `The program of this tool was started ${LIMITS.starts} times in this run and ended each time, so it is not started again.`,
  calls: `This run has used its ${LIMITS.calls} calls of tools from plugins. Work with what you have.`,
  files: 'The files of this plugin could not be prepared for the container.',
  stopped: 'The work was stopped before the tool answered.',
  busy: 'Too many tools of plugins run or start at the same time. Try it again in a minute.',
} as const

interface Listed { /** Null when it cannot be used. */ schema: Record<string, unknown> | null; why: string | null }
type Listing = ReadonlyMap<string, Listed>

interface Session {
  plugin: Installed
  listing: Listing
  call(tool: string, args: Record<string, unknown>, ctx: Parameters<LoopTool['execute']>[1]): Promise<string>
  isUp(): boolean
  /** Ends the container and waits until it is gone. Again and again the same promise. */
  close(): Promise<Report | undefined>
}

const sameForm = (a: Listed | undefined, b: Listed | undefined): boolean => JSON.stringify(a?.schema) === JSON.stringify(b?.schema)
/** The tools that are declared, that the owner allowed, and that can run. */
const toolsOf = (p: Installed) => p.facts.program ? p.facts.tools.filter(t => p.allowed.includes(`tool ${t.name}`)) : []
/** An address works only without a key and on the normal port. */
export const hostsOf = (p: Installed): string[] => p.facts.services.filter(s => s.key === null && new URL(s.address).port === '' && p.allowed.includes(`service ${s.address}`)).map(s => new URL(s.address).host)

/** Rejects as soon as the signal says stop. */
const orStop = <T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> => new Promise((resolve, reject) => {
  const stop = () => reject(new NotRun(TEXT.stopped))
  if (signal?.aborted) return stop()
  signal?.addEventListener('abort', stop, { once: true })
  promise.then(resolve, reject).finally(() => signal?.removeEventListener('abort', stop))
})

export interface ProgramsOptions {
  store: Store
  dataDir: string
  /** Left out, no tool of a plugin runs. */
  docker?: Docker | undefined
  /** For tests: a guard with other names and addresses. */
  guard?: string | undefined
  /** For tests: a shorter time for one call and for the start, and another pace. */
  times?: { callMs?: number; startMs?: number; pace?: { starts: number; ms: number } } | undefined
}
export interface RunTools {
  /** Starts what has to be asked for its tools. Called before every model call, and quick when there is nothing new. */
  prepare(signal: AbortSignal | undefined): Promise<void>
  /** For the next model call. `taken`: names that are in use. */
  tools(taken: ReadonlySet<string>): LoopTool[]
  close(): Promise<void>
}
export type Programs = ReturnType<typeof openPrograms>

export function openPrograms({ store, dataDir, docker, guard = GUARD, times = {} }: ProgramsOptions) {
  const callMs = times.callMs ?? LIMITS.callMs
  const startMs = times.startMs ?? LIMITS.startMs
  const pace = times.pace ?? LIMITS.pace
  const containers = openContainers(store, docker)
  const root = join(dataDir, 'tools')
  const owner = createHash('sha256').update(realpathSync(dataDir)).digest('hex').slice(0, 32)
  const sessions = new Set<Session>()
  /** What the program of these exact files offers. So a run whose agent never calls the tool starts no container. */
  const listings = new Map<string, Listing>()
  const problems = new Map<string, PluginProblemNote>()
  const closed = new AbortController()
  /** Those that are on their way. */
  const starts = new Set<Promise<void>>()

  // Places. Who waits holds none, so nobody waits for somebody who waits.
  let used = 0
  const waiting: (() => void)[] = []
  async function place(signal: AbortSignal | undefined, deadlineAt = Infinity): Promise<() => void> {
    if (used < LIMITS.containers) used++
    else {
      let take!: () => void
      const turn = new Promise<void>(resolve => { waiting.push(take = resolve) })
      const left = deadlineAt === Infinity ? undefined : setTimeout(() => late.abort(), Math.max(0, deadlineAt - Date.now()))
      const late = new AbortController()
      try { await orStop(turn, AbortSignal.any([late.signal, ...(signal ? [signal] : [])])) } catch (e) {
        const at = waiting.indexOf(take)
        // The turn came in the same moment, so it goes on to the next one.
        if (at < 0) free(); else waiting.splice(at, 1)
        throw late.signal.aborted ? new NotRun(TEXT.busy) : e
      } finally { clearTimeout(left) }
    }
    let isFree = false
    return () => { if (!isFree) { isFree = true; free() } }
  }
  function free(): void {
    const next = waiting.shift()
    if (next) next(); else used--
  }

  /** When the newest containers were started. */
  const newest: number[] = []
  /** Waits until one more may start. It waits only for the clock, so it may hold its place. */
  async function inPace(signal: AbortSignal | undefined, deadlineAt = Infinity): Promise<void> {
    for (;;) {
      const now = Date.now()
      while (newest.length && newest[0]! <= now - pace.ms) newest.shift()
      if (newest.length < pace.starts) { newest.push(now); return }
      const ms = newest[0]! + pace.ms - now
      if (now + ms >= deadlineAt) throw new NotRun(TEXT.busy)
      try { await sleep(ms, undefined, { signal: AbortSignal.any([closed.signal, ...(signal ? [signal] : [])]) }) } catch { throw new NotRun(TEXT.stopped) }
    }
  }

  // What an earlier Corpo on this data folder left behind. Nothing starts before it is gone.
  let cleaning: Promise<boolean> | undefined
  let isClean = !existsSync(root)
  async function clean(): Promise<boolean> {
    if (isClean || !docker) return isClean
    cleaning ??= docker.clean(owner).catch(() => false).then(good => {
      if (good) {
        isClean = true
        try { for (const name of readdirSync(root)) rmSync(join(root, name), { recursive: true, force: true }) } catch { /* the next start tries it again */ }
      }
      return good
    }).finally(() => { cleaning = undefined })
    return cleaning
  }

  /** The files come from the database. Returns the folder of this start, with the files of the plugin in "plugin". */
  function unpack(p: Installed): string {
    const folder = join(root, randomUUID())
    try {
      const files = store.all<PluginFile>('select path, content from plugin_file where plugin_id=? order by path', p.id)
      for (const f of files) {
        const path = join(folder, 'plugin', f.path)
        mkdirSync(dirname(path), { recursive: true, mode: 0o755 })
        writeFileSync(path, f.content, { mode: 0o644 })
      }
      if (checksumOf(readFolder(join(folder, 'plugin'))) !== p.checksum) throw new NotRun(TEXT.files)
      return realpathSync(folder)
    } catch (e) {
      try { rmSync(folder, { recursive: true, force: true }) } catch { /* it goes at the next start */ }
      // A full disk is a problem of this tool first. The work itself finds it with its next file.
      if (e instanceof NotRun || !isStorageError(e) || 'syscall' in (e as object)) throw new NotRun(TEXT.files)
      throw e
    }
  }

  const whyOf = (r: Report | undefined): string => !r || r.why === 'asked' ? TEXT.wrong : r.why === 'line' || r.why === 'output' ? TEXT.large : r.why === 'wrong' ? TEXT.wrong
    : r.code === 125 || r.code === 126 || r.code === 127 ? TEXT.docker : r.code === 137 ? TEXT.memory : TEXT.exit

  /** Starts the program and asks for its tools. Throws a NotRun, and then nothing of it is left. `later` gets what it wrote. */
  function start(...asked: Parameters<typeof startNow>): Promise<Session> {
    const made = startNow(...asked)
    const done = made.then(() => {}, () => {}).finally(() => starts.delete(done))
    starts.add(done)
    return made
  }
  async function startNow(p: Installed, signal: AbortSignal | undefined, deadlineAt?: number, later: (r: Report | undefined) => void = () => {}): Promise<Session> {
    const give = await place(signal, deadlineAt)
    let folder: string | undefined
    try {
      const not = await orStop(containers.check(), signal)
      if (not) throw new NotRun(not)
      if (!await orStop(clean(), signal)) throw new NotRun(TEXT.docker)
      await inPace(signal, deadlineAt)
      folder = unpack(p)
    } catch (e) {
      give()
      throw e
    }
    const at = folder
    const name = `corpo-tool-${randomUUID()}`
    const hosts = hostsOf(p)
    const names = toolsOf(p).map(t => t.name)
    const plan: GuardPlan = { docker: docker!.command() ?? 'docker', name, folder: at, hosts, tools: names, run: runArgs({ name, owner, folder: join(at, 'plugin'), script: p.facts.program!.script, hasProxy: hosts.length > 0 }) }
    const stop = () => { try { writeFileSync(join(at, STOP), '') } catch { /* the folder is gone, and the guard looks for that too */ } }
    const end = async (mcp?: McpTools): Promise<Report | undefined> => {
      stop()
      await mcp?.close()
      // The guard writes its last report when the container is gone. Steward does not always wait for that.
      let report: Report | undefined
      for (const late = Date.now() + LAST_WORD_MS; ; await new Promise(r => setTimeout(r, 20))) {
        try { report = JSON.parse(readFileSync(join(at, REPORT), 'utf8')) as Report } catch { /* not there yet, or only half of it */ }
        if (typeof report?.code === 'number' || Date.now() > late) break
      }
      // Then the guard was killed itself.
      if (typeof report?.code !== 'number') await docker!.drop(name)
      // What cannot be removed now goes at the next start.
      try { rmSync(at, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }) } catch { /* see above */ }
      give()
      later(report)
      return report
    }

    const stops = AbortSignal.any([closed.signal, ...(signal ? [signal] : [])])
    const late = AbortSignal.timeout(Math.max(1, Math.floor(Math.min(startMs, (deadlineAt ?? Infinity) - Date.now()))))
    for (const s of [stops, late]) s.addEventListener('abort', stop, { once: true })
    if (stops.aborted) stop()
    let mcp: McpTools
    try {
      mcp = await mcpTools({ [SERVER]: { command: process.execPath, args: [guard, JSON.stringify(plan)], env: dockerEnv(), cwd: at } }, {
        connectTimeoutMs: startMs, callTimeoutMs: callMs, resultMaxBytes: LIMITS.result, reconnect: { initialMs: NEVER, maxMs: NEVER, healthyMs: NEVER },
      })
    } catch (e) {
      const report = await end()
      if (report?.code === 125) void containers.check(0)
      throw new NotRun(stops.aborted ? TEXT.stopped : late.aborted || (e instanceof McpToolsError && e.reason === 'timeout') ? TEXT.slowStart : whyOf(report))
    } finally { for (const s of [stops, late]) s.removeEventListener('abort', stop) }

    const defs = new Map(mcp.tools.map(t => [t.name.slice(SERVER.length + 2), t]))
    const listing: Listing = new Map(names.map(n => {
      const schema = defs.get(n)?.parameters
      const why = schema?.[WHY_NOT]
      return [n, !schema ? { schema: null, why: TEXT.gone } : typeof why === 'string' ? { schema: null, why: `What it takes cannot be used: ${why}.` } : { schema, why: null }]
    }))
    let closing: Promise<Report | undefined> | undefined
    const session: Session = {
      plugin: p, listing,
      isUp: () => !closing && mcp.status()[SERVER] === 'up',
      close: () => closing ??= end(mcp).finally(() => sessions.delete(session)),
      async call(tool, args, ctx) {
        try { return await defs.get(tool)!.execute(args, { signal: ctx.signal, ...(ctx.deadlineAt === undefined ? {} : { deadlineAt: ctx.deadlineAt }) } as never) } catch (e) {
          const code = (e as { code?: unknown }).code
          // The tool says itself that something failed. These are its own words.
          if (code === 'TOOL_THREW') throw new SaidByTool(e instanceof Error ? e.message : '')
          const report = await session.close()
          throw new NotRun(ctx.signal?.aborted || code === 'ABORTED' ? TEXT.stopped : code === 'TOOL_TIMEOUT' ? TEXT.slow : whyOf(report))
        }
      },
    }
    sessions.add(session)
    if (stops.aborted) { await session.close(); throw new NotRun(TEXT.stopped) }
    return session
  }

  /** The newest one of each plugin, for the owner. */
  function keepProblem(p: Installed, text: string, log: string): void {
    problems.set(p.id, { at: store.now(), text, log: visible(log) })
    if (!closed.signal.aborted) store.write(() => store.event('plugin.trouble', {}, { plugin: p.id }))
  }

  const unsubscribe = store.subscribe(e => {
    const { plugin } = e.data
    if (e.type === 'plugin.updated' || e.type === 'plugin.removed') {
      problems.delete(String(plugin))
      for (const s of [...sessions]) if (s.plugin.id === plugin) void s.close()
    }
  })

  return {
    containers,
    /** Takes away what the last Corpo on this data folder left. It asks Docker only when there was something. */
    begin(): void { void clean() },

    /** Whether the tools of an installed plugin can run now. Null for a plugin without tools. */
    stateOf(p: Installed) {
      if (!p.facts.program) return null
      const known = containers.known()
      return { canRun: known && known.why === null, why: known?.why ?? null, lastProblem: problems.get(p.id) ?? null }
    },

    /** For one run. Nothing starts before it is needed. */
    forRun({ claim, callId }: Pick<ToolContext, 'claim' | 'callId'>, agentId: string): RunTools {
      const mine = new Map<string, Session>()
      /** How often each plugin was started in this run, without those that only made room. */
      const starts = new Map<string, number>()
      /** What the model was told about each plugin, by its installation. */
      const told = new Map<string, Listing>()
      const asked = new Set<string>()
      const over = new AbortController()
      const starting = new Map<string, AbortController>()
      const mayRun = (): Installed[] => installedPlugins(store).filter(p => toolsOf(p).length > 0 && mayUse(store, p.id, agentId))
      const unsubscribeRun = store.subscribe(e => {
        if (e.type !== 'plugin.access' || e.data.agent !== agentId || e.data.allowed !== false) return
        starting.get(String(e.data.plugin))?.abort()
        void mine.get(String(e.data.plugin))?.close()
      })

      async function open(p: Installed, signal: AbortSignal | undefined, deadlineAt?: number): Promise<Session> {
        const there = mine.get(p.id)
        if (there?.isUp() && there.plugin.installation === p.installation) return there
        // It ended between two calls, or it is from before an update.
        const before = await there?.close()
        if (before && before.why !== 'asked') keepProblem(p, whyOf(before), before.log)
        mine.delete(p.id)
        const n = starts.get(p.installation) ?? 0
        if (n >= LIMITS.starts) throw new NotRun(TEXT.starts)
        // Calls of a run come one after the other, so its other containers do nothing now. They make room before this one waits.
        if (used >= LIMITS.containers) {
          for (const [id, s] of [...mine]) {
            await s.close()
            mine.delete(id)
            starts.set(s.plugin.installation, (starts.get(s.plugin.installation) ?? 1) - 1)
          }
        }
        starts.set(p.installation, n + 1)
        const taken = new AbortController()
        starting.set(p.id, taken)
        let log = ''
        try {
          const s = await start(p, AbortSignal.any([taken.signal, over.signal, ...(signal ? [signal] : [])]), deadlineAt, r => { log = r?.log ?? '' })
          mine.set(p.id, s)
          listings.set(p.checksum, s.listing)
          return s
        } catch (e) {
          if (e instanceof NotRun && e.message !== TEXT.stopped) keepProblem(p, e.message, log)
          throw e
        } finally { starting.delete(p.id) }
      }

      async function call(p: Installed, tool: string, args: Record<string, unknown>, ctx: Parameters<LoopTool['execute']>[1]): Promise<string> {
        const now = installedPlugin(store, p.id)
        const mayStill = () => mayUse(store, p.id, agentId) && installedPlugin(store, p.id)?.installation === p.installation
        const gone = 'you may no longer use this tool'
        if (!now || !mayStill() || !toolsOf(now).some(t => t.name === tool)) throw new ToolRefusal(gone)
        // Counted before anything starts, so that a crash cannot hand out more.
        store.write(() => {
          mustOwn(store, claim)
          if (store.get<{ n: number }>(`select count(*) n from event where run_id=? and type='plugin.called'`, claim.runId)!.n >= LIMITS.calls) throw new ToolRefusal(TEXT.calls)
          store.event('plugin.called', { taskId: claim.taskId, runId: claim.runId }, { plugin: p.id, call: callId() })
        })
        const from = `the tool ${tool} of the plugin ${p.id}`
        const outside = (text: string): string => {
          if (!mayStill()) throw new ToolRefusal(gone)
          store.write(() => markUntrusted(store, claim))
          return wrapUntrusted(visible(text), from)
        }
        try {
          const s = await open(now, ctx.signal, ctx.deadlineAt)
          const listed = s.listing.get(tool)!
          const before = told.get(p.installation)
          told.set(p.installation, s.listing)
          if (!listed.schema) throw new NotRun(listed.why!)
          if (before && !sameForm(before.get(tool), listed)) throw new NotRun(TEXT.changed)
          return outside(await s.call(tool, args, ctx) || '(The tool gave an empty answer.)')
        } catch (e) {
          if (e instanceof SaidByTool) throw new ToolRefusal(`the tool says that it failed.\n${outside(e.message)}`)
          if (!(e instanceof NotRun)) throw e
          if (!mayStill()) throw new ToolRefusal(gone)
          const s = mine.get(p.id)
          if (s && !s.isUp() && e.message !== TEXT.stopped) keepProblem(p, e.message, (await s.close())?.log ?? '')
          throw new ToolRefusal(e.message)
        }
      }

      return {
        async prepare(signal) {
          for (const p of mayRun()) {
            if (listings.has(p.checksum) || asked.has(p.installation)) continue
            asked.add(p.installation)
            // Without the list the agent still gets the tools, and its first call says what is wrong.
            try { await open(p, signal) } catch (e) { if (!(e instanceof NotRun)) throw e }
          }
        },
        tools(taken) {
          const names = new Set(taken)
          return mayRun().flatMap(p => {
            const listing = mine.get(p.id)?.plugin.installation === p.installation ? mine.get(p.id)!.listing : listings.get(p.checksum)
            if (listing) told.set(p.installation, listing)
            return toolsOf(p).flatMap((t): LoopTool[] => {
              const name = fullName(p.id, t.name)
              const schema = listing ? listing.get(t.name)?.schema : ANY_FORM
              if (!schema || names.has(name)) return []
              names.add(name)
              return [{ name, description: t.does, parameters: schema, execute: (args, ctx) => call(p, t.name, args, ctx) }]
            })
          })
        },
        async close() {
          over.abort()
          unsubscribeRun()
          await Promise.all([...mine.values()].map(s => s.close()))
        },
      }
    },

    /** Starts the program once for the owner, asks for its tools, and ends it. */
    async tryOut(p: Installed): Promise<Omit<TryPluginAnswer, 'asOf'>> {
      const began = Date.now()
      let report: Report | undefined
      const all = (tool: (name: string) => { works: boolean; why: string | null; takes: object | null }) => toolsOf(p).map(t => ({ name: t.name, does: t.does, ...tool(t.name) }))
      try {
        const s = await start(p, undefined, Date.now() + startMs, r => { report = r })
        const ms = Date.now() - began
        listings.set(p.checksum, s.listing)
        await s.close()
        const tools = all(name => { const l = s.listing.get(name)!; return { works: l.why === null, why: l.why, takes: l.schema } })
        return { works: tools.some(t => t.works), why: tools.some(t => t.works) ? null : 'The program started, but none of its tools can be used.', tools, others: (report?.others ?? []).map(visible), ms, log: visible(report?.log ?? '') }
      } catch (e) {
        if (!(e instanceof NotRun)) throw e
        return { works: false, why: e.message, tools: all(() => ({ works: false, why: null, takes: null })), others: [], ms: null, log: visible(report?.log ?? '') }
      }
    },

    /** Ends everything that runs, and waits for it. */
    async close(): Promise<void> {
      closed.abort()
      unsubscribe()
      containers.close()
      await Promise.all(starts)
      await Promise.all([...sessions].map(s => s.close()))
    },
  }
}

/** An error that the tool itself reports, in its own words. */
class SaidByTool extends Error {}
