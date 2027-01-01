// Everything that the page of a plugin can ask Corpo for. This list is the only one: the check of a plugin.json, the words that
// the owner reads before he allows it, and the check of each call all come from here.
import type { PluginPermission } from '../api-types.ts'

export const PERMISSIONS = {
  'briefs.read': { text: 'Read the briefs of all projects, with their stories and your marks', tools: ['list_briefs', 'get_brief'] },
  'briefs.mark': { text: 'Save your marks on briefs and stories, such as useful, or less like this', tools: ['mark_brief', 'mark_story'] },
  'schedules.read': { text: 'See the schedules of agents that use a skill of this plugin: project, title, next start and last run', tools: ['my_schedules'] },
} as const satisfies Record<PluginPermission, { text: string; tools: readonly string[] }>

export type DataTool = (typeof PERMISSIONS)[PluginPermission]['tools'][number]

export const isPermission = (text: string): text is PluginPermission => Object.hasOwn(PERMISSIONS, text)
/** The permission that a tool needs. Nothing for a tool that does not exist. */
export const permissionFor = (tool: string): PluginPermission | undefined =>
  (Object.keys(PERMISSIONS) as PluginPermission[]).find(p => (PERMISSIONS[p].tools as readonly string[]).includes(tool))
