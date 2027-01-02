// Plugins from a file: what the browser reads from the disk, the way to the server, and throwing one away. What a plugin may hold
// is decided by the server. Nothing of it is written into the storage of the browser.
import { onScopeDispose, ref, shallowRef } from 'vue'
import type { DiscardPackageAnswer, UploadPackageAnswer } from '../../../server/src/api-types.ts'
import { postZip, problemOf, type Problem } from './api.ts'
import { grouped } from './format.ts'
import { changed } from './live.ts'
import { newId, useSending } from './sending.ts'
import { zipOf, zipSize } from './zip.ts'

/** Far more files than a plugin may have, so that the server still says which one is too many. `bytes` is what one request can hold. */
const MOST = { files: 2000, bytes: 6 * 1024 * 1024 } as const
const RULE = 'A plugin may have 200 files and 5 MB. Nothing was sent.'
const mb = (n: number): string => `${(n / 1e6).toFixed(1)} MB`

export interface Chosen { name: string, zip: Uint8Array<ArrayBuffer> }

/** What the systems put into a folder by themselves. The server skips the same ones in a .zip file. */
const isAdded = (parts: readonly string[]): boolean => parts.includes('__MACOSX') || parts.at(-1)!.startsWith('._') || ['.DS_Store', 'Thumbs.db', 'desktop.ini'].includes(parts.at(-1)!)

/** Where most of the files are, to say what makes the folder so large. */
function mostIn(all: readonly { parts: string[] }[]): string {
  const counts = new Map<string, number>()
  for (const { parts } of all) {
    const at = parts.includes('node_modules') ? 'node_modules' : parts.length > 1 ? parts[0]! : ''
    counts.set(at, (counts.get(at) ?? 0) + 1)
  }
  const [name, n] = [...counts].sort((a, b) => b[1] - a[1])[0]!
  return name && n > all.length / 2 ? `, most of them in ${name}` : ''
}

/** The folder as a .zip file, or in words why it was not even read. Every other hidden file goes along, and the server refuses it by name. */
export async function packFolder(list: readonly File[]): Promise<Chosen | string> {
  const all = list.map(file => ({ file, parts: file.webkitRelativePath.split('/').slice(1) })).filter(f => f.parts.length && !isAdded(f.parts))
  if (!all.length) return 'There is no file in this folder.'
  if (all.length > MOST.files) return `This folder has ${grouped(all.length)} files${mostIn(all)}. ${RULE}`
  const files = all.map(({ file, parts }) => ({ file, path: parts.join('/'), size: file.size })).sort((a, b) => a.path < b.path ? -1 : 1)
  if (zipSize(files) > MOST.bytes) return `This folder has ${mb(files.reduce((n, f) => n + f.size, 0))}. ${RULE}`
  const read = []
  for (const { file, path } of files) read.push({ path, content: new Uint8Array(await file.arrayBuffer()) })
  // Always the same time, so that the same files are the same content.
  return { name: list[0]!.webkitRelativePath.split('/')[0]!, zip: zipOf(read, new Date(1980, 0, 1)) }
}
export async function readPackage(file: File): Promise<Chosen | string> {
  if (file.size > MOST.bytes) return `This file has ${mb(file.size)}. ${RULE}`
  return { name: file.name, zip: new Uint8Array(await file.arrayBuffer()) }
}

const isSame = (a: Chosen, b: Chosen): boolean => a.name === b.name && a.zip.length === b.zip.length && a.zip.every((x, i) => x === b.zip[i])

/** The last package that was sent from here. An answer that is older than it does not know it yet. */
export const added = shallowRef<{ id: string, asOf: string } | null>(null)

/** Sends one. The same content keeps its request id until it went through, so a second try never counts twice. */
export function useUpload() {
  const problem = ref<Problem | null>(null)
  let last: { chosen: Chosen, id: string } | null = null
  let isHere = true
  onScopeDispose(() => { isHere = false; last = null })
  /** Undefined when it did not work, or when the owner has left the page meanwhile. */
  async function upload(chosen: Chosen): Promise<UploadPackageAnswer | undefined> {
    problem.value = null
    if (!last || !isSame(last.chosen, chosen)) last = { chosen, id: newId() }
    try {
      const done = await postZip<UploadPackageAnswer>(`/api/packages?requestId=${last.id}&fileName=${encodeURIComponent(chosen.name)}`, chosen.zip)
      last = null
      added.value = { id: done.id, asOf: done.asOf }
      changed(['/api/plugins', '/api/catalogue', `/api/packages/${done.id}/skills`], done.asOf)
      return isHere ? done : undefined
    } catch (e) {
      problem.value = problemOf(e)
      return undefined
    }
  }
  return { problem, upload }
}

/** Throws a waiting package away, and only the one with this checksum. `then` comes before the lists load again. One that is gone already is what the owner wanted too. */
export function useDiscard() {
  const { busy, problem, send } = useSending('discard-package', true)
  async function discard(id: string, checksum: string | null, then?: () => unknown): Promise<boolean> {
    const done = await send<DiscardPackageAnswer>(`/api/packages/${id}/discard`, { checksum })
    if (!done && problem.value?.code !== 'not_found') return false
    problem.value = null
    await then?.()
    if (done) changed(['/api/plugins', '/api/catalogue'], done.asOf)
    return true
  }
  return { busy, problem, discard }
}
