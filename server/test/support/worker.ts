// A server process for the crash tests: opens the engine, works until nothing is left, and can kill itself on the way.
import { AlreadyRunningError } from '../../src/db/open.ts'
import { openEngine } from '../../src/engine/engine.ts'
import { standIn, taskTitle } from './model.ts'
import { fixed } from './models.ts'

export interface WorkerPlan {
  /** SIGKILL at the nth event of this type, or in the nth model call. Fields that are left out match everything. */
  kill?: { event?: string; data?: Record<string, unknown>; model?: true; task?: string; nth?: number; /** At the nth event that is saved from now on, while its transaction is still open. */ inside?: true; /** Before the nth transaction begins. */ write?: true }
  /** What the clock shows at the start. */
  now?: number
  /** Sends the owner's message in the first model call. */
  say?: string
  /** Answers every open question at the start. */
  answer?: string
  /** Stays alive until its input is closed. */
  hold?: boolean
}

const [dataDir = '', json = '{}'] = process.argv.slice(2)
const plan = JSON.parse(json) as WorkerPlan
let left = plan.kill?.nth ?? 1
const die = () => { if (--left === 0) process.kill(process.pid, 'SIGKILL') }

const began = Date.now()
let said = false
const model = standIn(messages => {
  const title = taskTitle(messages)
  if (plan.say && !said) {
    said = true
    const thread = engine.store.get<{ id: string }>('select thread_id id from task where title=?', title)!
    engine.sendOwnerMessage(thread.id, plan.say)
  }
  if (plan.kill?.model && (plan.kill.task ?? title) === title) die()
})

function open() {
  try {
    return openEngine({ dataDir, modelFor: () => fixed(model), ...(plan.now ? { now: () => plan.now! + Date.now() - began } : {}), onHalt: e => { console.error(e); process.exit(4) } })
  } catch (e) {
    if (e instanceof AlreadyRunningError) process.exit(3)
    throw e
  }
}
const engine = open()

engine.subscribe(e => {
  const k = plan.kill
  if (!k || k.model || k.inside || k.write) return
  if (k.event && k.event !== e.type) return
  if (k.task && engine.store.get<{ title: string }>('select title from task where id=?', e.taskId)?.title !== k.task) return
  if (Object.entries(k.data ?? {}).some(([key, v]) => e.data[key] !== v)) return
  die()
})

const { event, write } = engine.store
if (plan.kill?.inside) engine.store.event = (...args) => { die(); event.apply(engine.store, args) }
if (plan.kill?.write) engine.store.write = (...args) => { die(); return write.apply(engine.store, args) as never }

if (plan.answer) for (const q of engine.openQuestions()) engine.answerQuestion(q.id, plan.answer)
engine.start()
console.log('ready')

if (plan.hold) await new Promise<void>(done => { process.stdin.on('end', done).resume() })
const busy = () => engine.store.get(`select 1 from run where state in ('queued','working')`) !== undefined
while (busy()) await new Promise(r => setTimeout(r, 5))
await engine.close()
process.exit(0)
