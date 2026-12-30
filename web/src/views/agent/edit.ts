// The change of an agent, from the first letter to the saved version.
import { until } from '@vueuse/core'
import { computed, nextTick, ref, watch, type Ref } from 'vue'
import type { AgentDetail, AgentSavedAnswer } from '../../../../server/src/api-types.ts'
import { changesAsText, draftOfAgent, fieldsOfAgent, focusField, touches, useKept, type AgentDraft, type LimitBounds, type Wrong } from '../../state/agents.ts'
import { announce } from '../../state/announce.ts'
import { useLeaving } from '../../state/leaving.ts'
import { changed } from '../../state/live.ts'
import { useSending } from '../../state/sending.ts'

/** What is typed, what it started from, and the version that this was. */
interface Kept { basedOn: number; from: AgentDraft; now: AgentDraft }
const same = (a: AgentDraft, b: AgentDraft): boolean => JSON.stringify(a) === JSON.stringify(b)

export function useEdit(agent: Ref<AgentDetail>, bounds: Ref<LimitBounds | null>, reload: () => void, focusOn: (what: string) => void) {
  const kept = useKept<Kept>(`agent:${agent.value.id}`)
  const wrong = ref<Wrong | null>(null)
  const saving = ref(false)
  const dropping = ref(false)
  const { problem, send } = useSending(() => `agent:${agent.value.id}`)
  watch(() => kept.value?.now, () => { wrong.value = null }, { deep: true })

  const begin = (): void => {
    const { version } = agent.value
    kept.value = { basedOn: version, from: draftOfAgent(agent.value), now: draftOfAgent(agent.value) }
    problem.value = null
    focusOn('[data-field=name] input')
  }
  const forget = (): void => { kept.value = null }
  const leaving = useLeaving(() => !!kept.value && !same(kept.value.from, kept.value.now), forget)

  function close(): void {
    forget()
    problem.value = null
    focusOn('[data-edit]')
  }
  async function say(w: Wrong): Promise<void> {
    wrong.value = w
    await nextTick()
    focusField(w.field)
  }

  async function save(): Promise<void> {
    if (saving.value || !kept.value || !bounds.value) return
    const fields = fieldsOfAgent(kept.value.now, bounds.value, !agent.value.about)
    if ('field' in fields) return say(fields)
    const sent = JSON.parse(JSON.stringify(kept.value.now)) as AgentDraft
    saving.value = true
    try {
      const done = await send<AgentSavedAnswer>(`/api/agents/${agent.value.id}`, { basedOn: kept.value.basedOn, ...fields })
      if (!done) {
        if (problem.value?.code === 'changed') return reload()
        if (problem.value?.code !== 'in_use') return
        const says = problem.value.message
        problem.value = null
        return await say({ field: 'name', says })
      }
      changed(touches(agent.value.id), done.asOf)
      announce(`Saved as version ${done.version}`)
      // Until the page has the new version, it would show the old text for a moment.
      await until(() => agent.value.version).toMatch(v => v >= done.version, { timeout: 3000 })
      if (!kept.value) return
      // What was typed while it was on its way stays.
      if (same(kept.value.now, sent)) close()
      else kept.value = { basedOn: done.version, from: sent, now: kept.value.now }
    } finally { saving.value = false }
  }

  return {
    kept, wrong, saving, problem, dropping, leaving, start: begin, save, forget, cancel: close,
    conflict: computed(() => problem.value?.code === 'changed'),
    typed: (): string => kept.value ? changesAsText(kept.value.from, kept.value.now) : '',
    loadNew: (): void => {
      dropping.value = false
      begin()
    },
  }
}
