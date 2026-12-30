// The text of one saved version of a file. It never changes, so it is asked for once.
import { ref, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { getText, problemOf, type Problem } from './api.ts'

/** Without an id nothing is asked. */
export function useFileText(versionId: MaybeRefOrGetter<string | undefined>) {
  const text = ref<string | null>(null)
  const problem = ref<Problem | null>(null)
  async function load(): Promise<void> {
    const id = toValue(versionId)
    text.value = null
    problem.value = null
    if (!id) return
    try {
      const got = await getText(`/api/files/${encodeURIComponent(id)}`)
      if (id === toValue(versionId)) text.value = got
    } catch (e) {
      if (id === toValue(versionId)) problem.value = problemOf(e)
    }
  }
  watch(() => toValue(versionId), load, { immediate: true })
  return { text, problem, load }
}

export const isMarkdown = (path: string): boolean => /\.(md|markdown)$/i.test(path)
