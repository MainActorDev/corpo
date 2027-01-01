// What the owner changed on the page of a plugin and could not be saved, when that page is no longer there to say so itself.
import { shallowReactive } from 'vue'
import type { PluginCallAnswer, PluginCallRequest } from '../../../server/src/api-types.ts'
import { post } from './api.ts'

export interface PluginChange { plugin: string, page: string, call: { tool: string, args: Record<string, unknown> } }

export const askForPlugin = (plugin: string, call: PluginChange['call']): Promise<PluginCallAnswer> =>
  post<PluginCallAnswer>(`/api/plugins/${encodeURIComponent(plugin)}/call`, call as PluginCallRequest)

/** A tool that saves something has a request id. Sending it again with the same one never does it twice. */
export const isChange = (args: Record<string, unknown>): boolean => typeof args.requestId === 'string'

export const unsaved = shallowReactive<PluginChange[]>([])
export function notSaved(c: PluginChange): void {
  if (!unsaved.some(x => x.call.args.requestId === c.call.args.requestId)) unsaved.push(c)
}
/** Who signs in next must not see it. */
export const forgetUnsaved = (): void => { unsaved.length = 0 }
