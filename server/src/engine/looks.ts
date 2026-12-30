// How the Designer looks at its pages. A look ends the run and makes the task wait; the page camera works outside of this
// server; and the pictures start the next run. While the task waits nothing runs, so it costs no time of the task.
import type { ImagePart, ProviderMessage } from '@mainactordev/steward'
import type { PageCamera, Shot } from '../camera.ts'
import { newId, type Store } from '../db/store.ts'
import type { FileStore } from '../files.ts'
import { saveMessage } from './history.ts'
import { askAboutCamera } from './questions.ts'
import { endRun, queueRun, type Claim } from './queue.ts'
import { setTaskState } from './state.ts'

export interface LookRow { id: string; task_id: string; run_id: string; version_a: string; version_b: string; state: 'open' | 'done' | 'failed' | 'stopped'; tries: number; blind: number; created_at: number; closed_at: number | null }

/** After this many failed tries in a row the owner is asked. */
const MAX_TRIES = 2
const EVERY_MS = 300

/** Ends the run and asks for pictures; only inside write(). The row is the job, so there can be only one. */
export function startLook(store: Store, claim: Claim, a: string, b: string): void {
  const id = newId()
  endRun(store, claim.runId, 'done')
  setTaskState(store, claim.taskId, 'waiting', 'runner')
  store.run(`insert into look(id,task_id,run_id,version_a,version_b,state,created_at) values(?,?,?,?,?,'open',?)`, id, claim.taskId, claim.runId, a, b, store.now())
  store.event('look.asked', { taskId: claim.taskId, runId: claim.runId }, { look: id })
}

/** The owner started the camera and wants another try; only inside write(). It is the same job, with new names in the folder. */
export function lookAgain(store: Store, taskId: string, runId: string): void {
  const look = store.get<LookRow>(`select * from look where run_id=? and state='failed'`, runId)!
  setTaskState(store, taskId, 'waiting', 'owner')
  store.run(`update look set state='open', closed_at=null where id=?`, look.id)
  store.event('look.asked', { taskId, runId }, { look: look.id })
}

const newestLook = (store: Store, taskId: string): LookRow | undefined =>
  store.get<LookRow>(`select * from look where task_id=? and state='done' order by rowid desc limit 1`, taskId)

/** True when the Designer saw pictures of exactly these versions. */
export function wasSeen(store: Store, taskId: string, a: string, b: string): boolean {
  const look = newestLook(store, taskId)
  return look !== undefined && look.blind === 0 && look.version_a === a && look.version_b === b
}

/** Whether the pictures of the newest look may go to the model. */
export const isBlind = (store: Store, taskId: string): boolean => newestLook(store, taskId)?.blind === 1
export function setBlind(store: Store, taskId: string, blind: boolean): void {
  const look = newestLook(store, taskId)
  if (look && (look.blind === 1) !== blind) store.run('update look set blind=? where id=?', blind ? 1 : 0, look.id)
}

const OLD = '(Here were pictures of older versions. They are no longer shown.)'
const BLIND = '(There were pictures of your pages, but the AI model that you think with cannot read pictures. Check both pages by reading their code: widths, contrast, long words, the phone. Then call show_directions.)'
const WORDS = { laptop: 'on a laptop, 1440 px wide', phone: 'on a phone, 390 px wide' }

function textOf(store: Store, look: LookRow, n: number): string {
  const version = (id: string) => store.get<{ n: number }>('select version n from file_version where id=?', id)!.n
  return [
    `Here are your pages as pictures. This is look ${n} of at most 3 in this round. In this order: direction A version ${version(look.version_a)} ${WORDS.laptop}, direction A ${WORDS.phone}, direction B version ${version(look.version_b)} ${WORDS.laptop}, direction B ${WORDS.phone}.`,
    'A picture shows at most the top 2,400 px of a page and is made smaller to fit, so small text can look less sharp than it is.',
    'Look at them like somebody who sees them for the first time: what stands out first, spacing, cut or overlapping parts, contrast, the phone. Name what is wrong. Fix it with save_direction and look again, or call show_directions when both are good.',
  ].join('\n')
}

/**
 * What the model gets of the saved history. Only the newest look keeps its pictures; each older one is one line of text.
 * In here a picture is still its checksum, so this is also what the highest cost is counted from.
 */
export function withNewestPictures(messages: readonly ProviderMessage[], sees: boolean): ProviderMessage[] {
  const newest = messages.findLastIndex(m => m.parts?.length)
  return messages.map((m, i) => {
    if (!m.parts?.length || (i === newest && sees)) return m
    const { parts: _parts, ...rest } = m
    return { ...rest, content: i === newest ? BLIND : OLD }
  })
}
export const hasPictures = (messages: readonly ProviderMessage[]): boolean => messages.some(m => m.parts?.length)

/** Puts the bytes in the place of the checksums, for the one request that goes out now. */
export const withBytes = (files: FileStore, messages: readonly ProviderMessage[]): ProviderMessage[] =>
  messages.map(m => m.parts?.length ? { ...m, parts: m.parts.map(p => ({ ...p, data: files.get(p.data).toString('base64') })) } : m)

export interface DeskOptions { store: Store; files: FileStore; camera: PageCamera; onError(e: unknown): void }

/** Brings the open looks to the camera and the pictures back. What it does follows from the database, so a restart changes nothing. */
export class CameraDesk {
  readonly #o: DeskOptions
  readonly #ready = new Map<string, Shot[]>()
  #timer: NodeJS.Timeout | undefined
  #unsubscribe: (() => void) | undefined
  running = false

  constructor(options: DeskOptions) { this.#o = options }

  start(): void {
    this.running = true
    this.#o.camera.keepOnly(new Set(this.#open().map(l => l.id)))
    this.#unsubscribe = this.#o.store.subscribe(e => { if (e.type === 'look.asked') this.#wake() })
    this.#wake()
  }

  close(): void {
    this.running = false
    this.#unsubscribe?.()
    clearTimeout(this.#timer)
  }

  #open(): LookRow[] { return this.#o.store.all<LookRow>(`select * from look where state='open' order by rowid`) }

  /** Asks the camera from time to time, and only while something waits for it. */
  #wake(): void {
    if (this.#timer || !this.running) return
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      try {
        const open = this.#open()
        // A stopped task no longer needs its pictures.
        for (const id of this.#asked) if (!open.some(l => id.startsWith(l.id))) this.#drop([id])
        for (const look of open) this.#work(look)
        if (this.#open().length) this.#wake()
      } catch (e) { this.#o.onError(e) }
    }, EVERY_MS)
  }

  readonly #asked = new Set<string>()
  #drop(ids: readonly string[]): void {
    for (const id of ids) {
      this.#o.camera.drop(id)
      this.#asked.delete(id)
      this.#ready.delete(id)
    }
  }

  #work(look: LookRow): void {
    const { store, files, camera } = this.#o
    const pages = [{ id: `${look.id}-${look.tries}-a`, version: look.version_a }, { id: `${look.id}-${look.tries}-b`, version: look.version_b }]
    const ids = pages.map(p => p.id)
    const states = pages.map(p => {
      if (this.#ready.has(p.id)) return 'done'
      this.#asked.add(p.id)
      const answer = camera.ask(p.id, () => files.get(store.get<{ sha: string }>('select sha256 sha from file_version where id=?', p.version)!.sha))
      if (answer.state === 'done') this.#ready.set(p.id, answer.shots)
      return answer.state
    })
    if (states.every(s => s === 'done')) {
      const shots = pages.flatMap(p => this.#ready.get(p.id)!.map(s => ({ ...s, version: p.version, sha256: files.put(s.png) })))
      store.write(() => this.#finish(look, shots))
      this.#drop(ids)
    } else if (states.includes('off')) {
      store.write(() => fail(store, look, 'The page camera does not run, so the Designer cannot look at its pages. Start it on the server with "pnpm camera", or with "docker compose up -d camera" when Corpo runs in containers. Then choose "Try again".'))
      this.#drop(ids)
    } else if (states.includes('slow') || states.includes('bad')) {
      const why = states.includes('slow') ? 'A page took too long' : 'What came back was not a usable picture'
      store.write(() => {
        if (store.run(`update look set tries=tries+1 where id=? and state='open'`, look.id) === 0) return
        store.event('look.failed', { taskId: look.task_id, runId: look.run_id }, { look: look.id, tries: look.tries + 1 })
        if ((look.tries + 1) % MAX_TRIES === 0) fail(store, look, `The page camera could not take the pictures, ${MAX_TRIES} times in a row. ${why}. Restart it on the server with "pnpm camera", or with "docker compose restart camera" when Corpo runs in containers. Then choose "Try again".`)
      })
      this.#drop(ids)
    }
  }

  /** The pictures, the message with them and the next run are saved together. */
  #finish(look: LookRow, shots: (Shot & { version: string; sha256: string })[]): void {
    const { store } = this.#o
    if (store.run(`update look set state='done', closed_at=? where id=? and state='open'`, store.now(), look.id) === 0) return
    for (const s of shots) store.run('insert into picture(id,look_id,file_version_id,view,sha256,width,height) values(?,?,?,?,?,?,?)', newId(), look.id, s.version, s.view, s.sha256, s.width, s.height)
    const parts = shots.map((s): ImagePart => ({ type: 'image', data: s.sha256, mimeType: 'image/png', name: `direction ${s.version === look.version_a ? 'A' : 'B'}, ${s.view}` }))
    const n = store.get<{ n: number }>(`select count(*) n from look where task_id=? and state='done' and created_at>=coalesce((select max(at) from decision_answer a join decision d on d.question_id=a.question_id where d.task_id=?),0)`, look.task_id, look.task_id)!.n
    const runId = queueRun(store, look.task_id, 'engine')
    saveMessage(store, look.task_id, runId, 'look', { role: 'user', content: textOf(store, look, n), parts })
    store.event('look.done', { taskId: look.task_id, runId: look.run_id }, { look: look.id })
  }
}

function fail(store: Store, look: LookRow, text: string): void {
  if (store.run(`update look set state='failed', closed_at=? where id=? and state='open'`, store.now(), look.id) === 0) return
  askAboutCamera(store, look.run_id, text)
}
