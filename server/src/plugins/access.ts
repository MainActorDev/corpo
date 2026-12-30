import type { Store } from '../db/store.ts'
import { mayGetPlugins } from '../engine/coordinator.ts'
import { OwnerError } from '../engine/errors.ts'

/** Installing a plugin gives no agent access. Only a row here does. */
export const mayUse = (store: Store, plugin: string, agentId: string): boolean =>
  store.get('select 1 from plugin_access where plugin=? and agent_id=?', plugin, agentId) !== undefined

/** Only inside write(). Returns whether something changed. */
export function setAccess(store: Store, plugin: string, agentId: string, allowed: boolean): boolean {
  const changed = allowed
    ? store.run('insert into plugin_access(plugin,agent_id,granted_at) values(?,?,?) on conflict do nothing', plugin, agentId, store.now()) > 0
    : store.run('delete from plugin_access where plugin=? and agent_id=?', plugin, agentId) > 0
  if (changed) store.event('plugin.access', {}, { plugin, agent: agentId, allowed })
  return changed
}

/** The same for the owner, who can name a plugin or an agent that is not there. */
export function changeAccess(store: Store, plugins: readonly { id: string }[], plugin: string, agentId: string, allowed: boolean): void {
  if (!plugins.some(p => p.id === plugin)) throw new OwnerError('not_found', 'There is no such plugin.')
  if (!mayGetPlugins(store).some(a => a.id === agentId)) throw new OwnerError('not_found', 'There is no such agent.')
  setAccess(store, plugin, agentId, allowed)
}
