import type { PluginsAnswer } from '../../../server/src/api-types.ts'
import { computed } from 'vue'
import { useAnswer } from '../state/live'
import { session } from '../state/session'

export const pageAt = (plugin: string): string => `/plugins/${plugin}/page`
/** The installed plugins that bring a page, by name. They stand in the menu below Plugins. */
export function usePluginPages() {
  const answer = useAnswer<PluginsAnswer>(() => session.signedIn ? '/api/plugins' : null)
  return computed(() => (answer.data?.plugins ?? []).filter(p => p.page).map(p => ({ id: p.id, name: p.name, to: pageAt(p.id) })).sort((a, b) => a.name.localeCompare(b.name)))
}
