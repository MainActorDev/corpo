// Packages: plugins that the owner brought as a .zip file and has not installed yet. They wait in the database. Nothing of them
// runs, and what is installed goes on as it is.
import type { Store } from '../db/store.ts'
import { OwnerError } from '../engine/errors.ts'
import type { Catalogue, Folder } from './catalogue.ts'
import { checksumOf, PluginProblem, type PluginFile } from './folder.ts'
import { installedPlugin } from './installed.ts'
import { readPlugin, shown } from './manifest.ts'
import { readZip } from './zip.ts'

export const WAITING = { most: 10, ms: 7 * 24 * 60 * 60_000, bytes: 6 * 1024 * 1024, fileName: 100 } as const

interface Row { id: string; checksum: string; file_name: string; created_at: number }
export interface Waiting { folder: Folder; checksum: string; fileName: string; waitingSince: number }

/** Only the name itself, in one line that can be shown. */
const nameOfFile = (input: string): string => shown(input.split(/[/\\]/).at(-1)!, WAITING.fileName).replace(/\p{Cs}/gu, '').trim() || 'package.zip'

function drop(store: Store, id: string): void {
  store.run('delete from package_file where package_id=?', id)
  store.run('delete from package where id=?', id)
}
/** Those that waited too long. They are not shown any more in the moment when their time ends, and this takes them away. */
export function dropOldPackages(store: Store): void {
  const old = () => store.all<{ id: string }>('select id from package where created_at<=?', store.now() - WAITING.ms)
  if (!old().length) return
  store.write(() => {
    for (const { id } of old()) {
      drop(store, id)
      store.event('package.discarded', {}, { plugin: id })
    }
  })
}

export type Packages = ReturnType<typeof openPackages>

export function openPackages(store: Store, catalogue: Catalogue) {
  /** A newer Corpo can bring a plugin with the name of one that waits. Then that one does not count any more. */
  const isOfCorpo = (id: string): boolean => catalogue.has(id) || installedPlugin(store, id)?.origin === 'catalogue'
  const rows = (): Row[] => store.all<Row>('select * from package where created_at>? order by id', store.now() - WAITING.ms).filter(r => !isOfCorpo(r.id))
  function read(r: Row): Waiting {
    const files = store.all<PluginFile>('select path, content from package_file where package_id=? order by path', r.id)
    const about = { checksum: r.checksum, fileName: r.file_name, waitingSince: r.created_at }
    try {
      return { ...about, folder: { ...readPlugin(files, []), id: r.id, problem: null, checksum: r.checksum, files } }
    } catch (e) {
      // It was good when it came, but a newer Corpo can be more strict.
      if (e instanceof PluginProblem) return { ...about, folder: { id: r.id, problem: e.message } }
      throw e
    }
  }
  return {
    /** By id. */
    all: (): Waiting[] => rows().map(read),
    one(id: string): Waiting | undefined {
      const row = rows().find(r => r.id === id)
      return row && read(row)
    },

    // Only inside write().

    /** Reads and checks all of the file, then keeps it. Throws a PluginProblem. */
    keep(zip: Buffer, fileName: string): { id: string; checksum: string } {
      const files = readZip(zip)
      const { id } = readPlugin(files, []).facts
      if (isOfCorpo(id)) throw new PluginProblem('plugin.json', 'Corpo brings a plugin with this name itself.')
      const waiting = rows()
      if (waiting.length >= WAITING.most && !waiting.some(r => r.id === id)) throw new OwnerError('too_many_waiting', `${WAITING.most} packages wait for an install already. Throw one away first.`)
      drop(store, id)
      const checksum = checksumOf(files)
      store.run('insert into package(id,checksum,file_name,person_id,created_at) values(?,?,?,?,?)', id, checksum, nameOfFile(fileName), store.by, store.now())
      for (const f of files) store.run('insert into package_file(package_id,path,content) values(?,?,?)', id, f.path, f.content)
      store.event('package.added', {}, { plugin: id })
      return { id, checksum }
    },
    /** It is installed now, so it waits no longer. The event of the install says the rest. */
    take: (id: string): void => drop(store, id),
    /** `seen`: the checksum of the one that the owner looked at. */
    discard(id: string, seen?: string): void {
      const row = rows().find(r => r.id === id)
      if (!row) throw new OwnerError('not_found', 'This package does not wait any more.')
      if (seen !== undefined && seen !== row.checksum) throw new OwnerError('changed', 'Another file of this plugin waits now, so nothing was thrown away.')
      drop(store, id)
      store.event('package.discarded', {}, { plugin: id })
    },
  }
}

// Versions, compared as semver.org says.

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][\da-zA-Z-]*))*))?(?:\+[\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*)?$/
const isNumber = (part: string): boolean => /^\d+$/.test(part)
/** Below zero when a is older. Numbers can be longer than a number of JavaScript is exact, and have no zeros in front. */
function compareParts(a: string, b: string): number {
  if (isNumber(a) && isNumber(b) && a.length !== b.length) return a.length - b.length
  if (isNumber(a) !== isNumber(b)) return isNumber(a) ? -1 : 1
  return a < b ? -1 : a > b ? 1 : 0
}
/** Null when one of the two is no version in this sense. */
export function isOlder(version: string, than: string): boolean | null {
  const [a, b] = [VERSION.exec(version), VERSION.exec(than)]
  if (!a || !b) return null
  for (const i of [1, 2, 3]) {
    const order = compareParts(a[i]!, b[i]!)
    if (order) return order < 0
  }
  // A version with a word behind it comes before the one without.
  if (a[4] === undefined || b[4] === undefined) return a[4] !== undefined && b[4] === undefined
  const [x, y] = [a[4].split('.'), b[4].split('.')]
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const order = compareParts(x[i]!, y[i]!)
    if (order) return order < 0
  }
  return x.length < y.length
}
