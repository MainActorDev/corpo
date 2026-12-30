// What a task has made for others. This file alone knows that of two page directions only the picked one counts. The handoff,
// the chat, the list of files and the coordinator all ask here.
import type { Store } from '../db/store.ts'

/** What the owner said about a page direction. */
export type Pick = 'open' | 'picked' | 'not picked'
/** `pick` is null for every file that is no page direction. */
export interface TaskFile { id: string; path: string; version: number; pick: Pick | null }

/** For a query with a file version `v`: its Pick, or null. */
export const PICK_OF_VERSION = `(select case when k.picked_version_id is null then 'open' when k.picked_version_id=v.id then 'picked' else 'not picked' end
  from direction d join task k on k.id=d.task_id where d.file_version_id=v.id)`

/** The result files of a task: the newest version of each file it made, and once the owner has picked a direction, only that one. */
export function resultFiles(store: Store, taskId: string): TaskFile[] {
  const newest = store.all<TaskFile>(
    `select v.id, f.path, v.version, ${PICK_OF_VERSION} pick from file_version v join file f on f.id=v.file_id
     where v.task_id=? and v.version=(select max(version) from file_version where file_id=v.file_id and task_id=v.task_id) order by f.path`, taskId)
  const picked = newest.filter(f => f.pick === 'picked')
  return picked.length ? picked : newest
}
