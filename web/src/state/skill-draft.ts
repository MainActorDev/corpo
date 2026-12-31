// The writing of a skill, from the first letter to the saved version.
import { until } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { SkillDetail, SkillDraft, SkillSavedAnswer } from '../../../server/src/api-types.ts'
import { announce } from './announce.ts'
import { useLeaving } from './leaving.ts'
import { changed } from './live.ts'
import { useSending, useTyped } from './sending.ts'
import { draftOfSkill, emptyDraft, sameDraft, savedNote, skillChangesAsText, skillTouches, wrongInDraft, type Wrong } from './skills.ts'

/** What is typed, what it started from, and the version that this was. 0 for a new skill. */
interface Kept { basedOn: number; from: SkillDraft; now: SkillDraft }

/** `skill` gives nothing while a new one is written. `reload` asks for the newest version, `show` leads the eye and the keyboard to what is wrong. */
export function useSkillDraft(skill: () => SkillDetail | undefined, reload: () => void, show: (at: string) => void) {
  const router = useRouter()
  const id = skill()?.id
  const name = `skill:${id ?? 'new'}`
  const tooFull = ref(false)
  const text = useTyped(name, () => { tooFull.value = true })
  const fresh = (): Kept => {
    const s = skill()
    return s ? { basedOn: s.version, from: draftOfSkill(s), now: draftOfSkill(s) } : { basedOn: 0, from: emptyDraft(), now: emptyDraft() }
  }
  const kept = ref<Kept>(text.value ? JSON.parse(text.value) as Kept : fresh())
  const dirty = computed(() => !sameDraft(kept.value.from, kept.value.now))
  let over = false
  // Only what the owner typed is kept. Without a change a reload shows what the server has by then.
  watch(kept, k => { if (!over) text.value = dirty.value ? JSON.stringify(k) : '' }, { deep: true })

  const wrong = ref<Wrong | null>(null)
  const saving = ref(false)
  const dropping = ref(false)
  const { problem, send, forget: forgetSent } = useSending(name)
  watch(() => kept.value.now, () => { wrong.value = null }, { deep: true })

  function forget(): void {
    over = true
    text.value = ''
    forgetSent()
  }
  const leaving = useLeaving(() => !over && dirty.value, forget)

  async function say(w: Wrong): Promise<void> {
    wrong.value = w
    await nextTick()
    show(w.at)
  }
  async function save(): Promise<void> {
    if (saving.value) return
    const { basedOn, now } = kept.value
    const w = wrongInDraft(now)
    if (w) return say(w)
    // The form is closed meanwhile, so nothing can be typed that would be lost. The focus comes back when it opens again.
    const at = document.activeElement as HTMLElement | null
    saving.value = true
    let taken = ''
    try {
      const draft = { ...now, name: now.name.trim() }
      const done = await send<SkillSavedAnswer>(id ? `/api/skills/${id}` : '/api/skills', id ? { basedOn, draft } : { draft })
      if (done) {
        changed(skillTouches(done.skillId), done.asOf)
        announce(done.version === basedOn ? 'Nothing was different, so there is no new version' : id ? `Saved as version ${done.version}` : `${draft.name} is saved`)
        // Until the page has the new version, it would show the old text for a moment.
        if (id) await until(() => skill()?.version ?? Infinity).toMatch(v => v >= done.version, { timeout: 3000 })
        forget()
        await router.replace({ path: `/company/skills/${done.skillId}`, state: { note: savedNote(done, basedOn) } })
      } else if (problem.value?.code === 'changed') reload()
      else if (problem.value?.code === 'in_use') {
        taken = problem.value.message
        problem.value = null
      }
    } finally { saving.value = false }
    if (taken) return say({ at: 'name', says: taken })
    await nextTick()
    if (document.activeElement === document.body && at?.isConnected) at.focus()
  }

  return {
    kept, wrong, saving, problem, dropping, leaving, tooFull, save,
    cancel: (): void => {
      forget()
      void router.replace(id ? `/company/skills/${id}` : '/company/skills')
    },
    conflict: computed(() => problem.value?.code === 'changed'),
    typed: (): string => skillChangesAsText(kept.value.from, kept.value.now),
    loadNew: (): void => {
      dropping.value = false
      problem.value = null
      forgetSent()
      kept.value = fresh()
      void nextTick(() => show('name'))
    },
  }
}
