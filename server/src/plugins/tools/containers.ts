// What Corpo knows about Docker: asked now and then, never for each request, and the download of the image after a click.
import type { ContainersAnswer } from '../../api-types.ts'
import type { Store } from '../../db/store.ts'
import { IMAGES } from './box.ts'
import type { Docker, DockerState } from './docker.ts'

/** Why no tool can start now. The same words for the owner and for an agent. */
export const WHY = {
  missing: 'Docker is not on this computer. Tools of plugins run only in it.',
  stopped: 'Docker does not run. Start it, and the tools work again.',
  image: 'The image that the tools run in is not downloaded yet. It is downloaded once, in Corpo.',
} as const
const whyOf = (s: DockerState): string | null => !s.isThere ? WHY.missing : !s.runs ? WHY.stopped : !s.hasImage ? WHY.image : null

/** Younger than this, an answer of Docker is used again. */
export const FRESH_MS = 10_000
/** So often a download tells how far it is. */
const TELL_MS = 1000
const NONE: DockerState = { isThere: false, runs: false, hasImage: false }

export type Containers = ReturnType<typeof openContainers>

/** Without `docker` nothing is ever asked or started. */
export function openContainers(store: Store, docker: Docker | undefined) {
  let last: { state: DockerState; at: number } | undefined
  let asking: Promise<DockerState> | undefined
  let download: ContainersAnswer['download'] = null
  const closed = new AbortController()

  const tell = (type: string, by: string | null = null) => { if (!closed.signal.aborted) store.write(() => store.event(type, {}), by) }
  function set(state: DockerState): void {
    const before = last
    last = { state, at: store.now() }
    if (!before || whyOf(before.state) !== whyOf(state)) tell('containers.changed')
  }
  /** At most one question at a time. */
  async function check(oldestMs = FRESH_MS): Promise<string | null> {
    if (last && store.now() - last.at < oldestMs) return whyOf(last.state)
    asking ??= (docker ? docker.look() : Promise.resolve(NONE)).catch(() => NONE).then(state => { set(state); return state }).finally(() => { asking = undefined })
    return whyOf(await asking)
  }

  async function pull(): Promise<void> {
    let told = 0
    const isGood = await docker!.pull((done, total) => {
      download = { ...download!, done, total }
      if (store.now() - told < TELL_MS) return
      told = store.now()
      tell('containers.progress')
    }, closed.signal).catch(() => false)
    if (closed.signal.aborted) return
    await check(0)
    const hasImage = last!.state.hasImage
    download = { ...download!, state: hasImage ? 'done' : 'failed', problem: hasImage ? null : isGood ? 'The download ended, but the image is not there. Try it again.' : 'The download did not finish. Look whether Docker runs and the internet works, and try it again.' }
    tell('containers.progress')
  }

  return {
    check,
    /** What is known without asking. Null while nothing is known: then it asks once, and the live updates tell when the answer is there. */
    known(): { why: string | null } | null {
      if (!last && !asking) void check()
      return last ? { why: whyOf(last.state) } : null
    },
    async answer(): Promise<Omit<ContainersAnswer, 'asOf'>> {
      const why = await check()
      const { state, at } = last!
      return { ...state, canRun: why === null, why, image: { name: IMAGES.node.name, bytes: IMAGES.node.bytes[process.arch] ?? Math.max(...Object.values(IMAGES.node.bytes)) }, download, checkedAt: at }
    },
    /** Only inside write(). Returns false when one is on its way already. The download starts after the change is saved. */
    download(): boolean {
      if (download?.state === 'running' || !docker) return false
      download = { state: 'running', startedAt: store.now(), done: 0, total: 0, problem: null }
      store.event('containers.download', {})
      setImmediate(() => { void pull() })
      return true
    },
    close: () => closed.abort(),
  }
}
