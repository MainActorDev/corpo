// Docker, which the tools of plugins run in: what is missing, and noticing by itself when it is there.
import { computed, onScopeDispose } from 'vue'
import type { ContainersAnswer, PluginExtras, PluginInfo } from '../../../server/src/api-types.ts'
import { useAnswer } from './live.ts'

/** The server asks Docker at most every 10 seconds, however often it is asked itself. */
const LOOK_MS = 5000
/** While everything is there, every sixth look is enough to notice that Docker was stopped. */
const CALM = 6

/** `asking`: nobody knows it yet. `unclear`: something is missing, and what it is comes in a moment. */
export type DockerState = 'ready' | 'asking' | 'unclear' | 'missing' | 'stopped' | 'image'

/** Asks nothing for a plugin without tools. */
export function useDocker(plugin: () => PluginExtras & Partial<Pick<PluginInfo, 'run'>>) {
  const answer = useAnswer<ContainersAnswer>(() => plugin().ownTools.length ? '/api/containers' : null)
  const state = computed((): DockerState => {
    const d = answer.data
    if (d) return d.canRun ? 'ready' : !d.isThere ? 'missing' : !d.runs ? 'stopped' : 'image'
    const canRun = plugin().run?.canRun
    return canRun === true ? 'ready' : canRun === false ? 'unclear' : 'asking'
  })
  const why = computed(() => answer.data ? answer.data.why : plugin().run?.why ?? null)
  // Nothing tells Corpo that Docker was started or stopped, so the open page looks again.
  let n = 0
  const timer = setInterval(() => {
    if (answer.data && document.visibilityState === 'visible' && (!answer.data.canRun || ++n % CALM === 0)) answer.reload()
  }, LOOK_MS)
  onScopeDispose(() => clearInterval(timer))
  return { answer, state, why }
}
