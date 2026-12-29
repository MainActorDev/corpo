import type { Store } from '../db/store.ts'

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
