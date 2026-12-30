// How a file of a project stands: whether it waits for the owner, is still in work, or is done.
import type { ProjectFile, VersionInfo } from '../../../server/src/api-types.ts'
import type { Status } from '../parts/states.ts'
import { ended, statusOf } from './format.ts'

export interface FileRow { path: string; newest: VersionInfo; versions: VersionInfo[]; group: 'asks' | 'open' | 'done'; status: Status; word?: string }

/** The mark of one version. Only a page of the Designer can be picked or not. */
export function markOf(v: VersionInfo): { status: Status; word?: string } {
  if (v.direction?.pick === 'picked') return { status: 'done', word: 'Picked' }
  if (v.direction?.pick === 'not picked') return { status: 'queued', word: 'Not picked' }
  if (v.direction && v.taskState === 'needs_you') return { status: 'needs', word: 'Waits for you' }
  return { status: statusOf[v.taskState] }
}

export function rowOf(f: ProjectFile): FileRow {
  const newest = f.versions.at(-1)!
  const mark = markOf(newest)
  return { path: f.path, newest, versions: f.versions, group: mark.word === 'Waits for you' ? 'asks' : ended(newest.taskState) ? 'done' : 'open', ...mark }
}

/** What stands above a file: the name that the Designer gave a page, or the last part of the path. */
export const titleOf = (path: string, v: VersionInfo): string => v.direction ? `${v.direction.letter}, ${v.direction.name}` : path.split('/').at(-1)!
