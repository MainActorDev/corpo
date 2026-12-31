// Skills in words, the draft of one, the download, and what is read from a folder. What a skill may hold is decided by the server.
import type { AgentUse, CheckSkillRequest, SettingKind, SizedFile, SkillDetail, SkillDraft, SkillFile, SkillNeed, SkillSavedAnswer, SkillSetting } from '../../../server/src/api-types.ts'
import { lines } from './format.ts'

export const MAX = { settings: 10, files: 100, total: 1_000_000 } as const

/** Every answer that a change of this skill touches. The live stream names the agents and threads a moment later. */
export const skillTouches = (id: string): string[] => ['/api/skills', `/api/skills/${id}`]
export const useTouches = (skill: string, agent: string): string[] => [...skillTouches(skill), '/api/agents', `/api/agents/${agent}`]

export const kinds: readonly (readonly [SettingKind, string])[] = [['text', 'Text'], ['number', 'Number'], ['choice', 'Choice'], ['yes or no', 'Yes or no']]
export const NO_USE: AgentUse = { on: false, use: 'fits', values: {} }
export const valueOf = (u: AgentUse, s: SkillSetting): string => u.values[s.id] ?? s.value

/** "a, b and c". Of a long list only the first ones. */
export function listed(all: readonly string[], most = Infinity): string {
  const list = all.length > most ? [...all.slice(0, most), `${all.length - most} more`] : all
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] ?? ''
}
export const agentsWord = (n: number): string => n === 0 ? 'No agent' : n === 1 ? '1 agent' : `${n} agents`
export const openedWord = (n: number): string => n === 0 ? 'not opened this week' : n === 1 ? 'opened once this week' : `opened ${n} times this week`
export const linesWord = (text: string): string => { const n = lines(text).length; return `${n} ${n === 1 ? 'line' : 'lines'}` }
/** All files on one page, each with a number for every line, would let the page stand still. */
export const manyLines = (files: readonly SkillFile[]): boolean => files.reduce((n, f) => n + lines(f.text).length, 0) > 20_000
export const programsOf = (needs: readonly SkillNeed[]) => needs.filter(n => n.kind === 'program')
export const toolsOf = (needs: readonly SkillNeed[]) => needs.filter(n => n.kind === 'tool').map(n => n.name)

const encoder = new TextEncoder()
export const sizeOf = (text: string): number => encoder.encode(text).length

// The draft

export const emptyDraft = (): SkillDraft => ({ name: '', description: '', body: '', files: [], settings: [], broken: null })
const isOwn = (f: SkillFile): boolean => f.path === 'SKILL.md' || f.path === 'corpo.json'
/** A copy, because the form writes into it. */
export const draftOfSkill = (s: SkillDetail): SkillDraft => ({
  name: s.name, description: s.description, body: s.body, broken: s.broken,
  files: s.allFiles.filter(f => !isOwn(f)).map(({ path, text }) => ({ path, text })), settings: s.settings.map(x => ({ ...x, choices: [...x.choices] })),
})
/** Compares text by text. Writing all of it as JSON at every letter would be slow for a large skill. */
export const sameDraft = (a: SkillDraft, b: SkillDraft): boolean =>
  a.name === b.name && a.description === b.description && a.body === b.body && a.broken === b.broken && JSON.stringify(a.settings) === JSON.stringify(b.settings)
  && a.files.length === b.files.length && a.files.every((f, i) => f.path === b.files[i]!.path && f.text === b.files[i]!.text)

/** What a text field makes of a text. */
export const asField = (text: string): string => text.replace(/\r\n?/g, '\n')
/** A field turns CRLF into LF by itself. When that is the only difference, the owner changed nothing and the old text stays. */
export const fromField = (typed: string, was: string | undefined): string => was !== undefined && typed === asField(was) ? was : typed

export interface Wrong { at: string, says: string }
/** Only what can be said right at the field. Everything else is refused by the server in its own words. */
export function wrongInDraft(d: SkillDraft): Wrong | null {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.name.trim())) return { at: 'name', says: d.name.trim() ? 'Use small letters, digits and single dashes, such as tone-of-voice.' : 'Give the skill a name.' }
  // The pages have these two as addresses of their own.
  if (['new', 'import'].includes(d.name.trim())) return { at: 'name', says: 'Corpo needs this name itself. Choose another one.' }
  if (!d.description.trim()) return { at: 'description', says: 'Say what it does and when to use it.' }
  if (!d.body.trim()) return { at: 'body', says: 'Write what the agent should do.' }
  if (d.broken !== null) return null
  for (const [i, s] of d.settings.entries()) {
    if (!s.label.trim()) return { at: `setting-${i}`, says: 'Give this setting a name.' }
    const choices = s.choices.map(c => c.trim())
    if (s.kind === 'choice' && (choices.length < 2 || choices.length > 10 || choices.includes('') || new Set(choices).size < choices.length)) return { at: `setting-${i}`, says: 'A choice needs 2 to 10 different words, with a comma between them.' }
    if (s.kind === 'number' && !isNumber(s.value.trim())) return { at: `setting-${i}`, says: 'Type a whole number up to 1,000,000 to start with.' }
  }
  return null
}
export const isNumber = (text: string): boolean => /^\d+$/.test(text) && Number(text) <= 1_000_000

/** Why a new file cannot have this name. */
export function wrongPath(path: string, d: SkillDraft): string {
  if (!path) return 'Type a name, such as examples.md.'
  if (path.startsWith('/') || path.split('/').includes('..')) return 'The file must stay in the folder of the skill.'
  if (!/^[\w.-]+(\/[\w.-]+)*$/.test(path)) return 'Use letters, digits, dots, dashes and /.'
  if (path.split('/').some(p => p.startsWith('.'))) return 'A name that starts with a dot is a hidden file. A skill cannot have one.'
  if (['skill.md', 'corpo.json', ...d.files.map(f => f.path.toLowerCase())].includes(path.toLowerCase())) return 'There is already a file with this name.'
  if (d.files.length + 2 > MAX.files) return 'A skill can have 100 files.'
  return ''
}

/** What is not saved yet, as text for the clipboard. One text alone comes without its name. */
export function skillChangesAsText(from: SkillDraft, to: SkillDraft): string {
  const settings = (d: SkillDraft) => d.settings.map(s => `${s.label} (${[s.kind, ...s.choices].join(', ')}): ${s.value}`).join('\n')
  const all: [string, string, string][] = [
    ['Name', from.name, to.name], ['What it does', from.description, to.description], ['SKILL.md', from.body, to.body], ['corpo.json', from.broken ?? '', to.broken ?? ''], ['Settings', settings(from), settings(to)],
    ...to.files.map((f): [string, string, string] => [f.path, from.files.find(x => x.path === f.path)?.text ?? '', f.text]),
    ...from.files.filter(f => !to.files.some(x => x.path === f.path)).map((f): [string, string, string] => [f.path, f.text, '(removed)']),
  ]
  const changed = all.filter(([, a, b]) => a !== b)
  return changed.length === 1 ? changed[0]![2] : changed.map(([name, , text]) => `${name}:\n${text}`).join('\n\n')
}

/** What the page of the skill says after a save. Empty when all is as the owner expects. */
export function savedNote(done: SkillSavedAnswer, basedOn: number | null): string {
  const n = done.removed.reduce((sum, r) => sum + r.count, 0)
  if (n) return `Saved. ${n} invisible ${n === 1 ? 'character was' : 'characters were'} removed.`
  return done.version === basedOn ? `Nothing was different, so it is still version ${done.version}.` : ''
}

// The folder as a .zip file, without compression.

const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0 })
const crc = (b: Uint8Array): number => (b.reduce((c, x) => table[(c ^ x) & 255]! ^ c >>> 8, 0xFFFFFFFF) ^ 0xFFFFFFFF) >>> 0
const numbers = (...list: [n: number, size: 2 | 4][]) => new Uint8Array(list.flatMap(([n, size]) => Array.from({ length: size }, (_, i) => n >>> 8 * i & 255)))
function zipOf(folder: string, files: readonly SkillFile[], at: Date): Blob {
  const [day, time] = [(at.getFullYear() - 1980) << 9 | (at.getMonth() + 1) << 5 | at.getDate(), at.getHours() << 11 | at.getMinutes() << 5 | at.getSeconds() >> 1]
  const [parts, ends]: [Uint8Array[], Uint8Array[]] = [[], []]
  let offset = 0
  for (const f of files) {
    const [name, text] = [encoder.encode(`${folder}/${f.path}`), encoder.encode(f.text)]
    // 0x800: the names are UTF-8.
    const about: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [time, 2], [day, 2], [crc(text), 4], [text.length, 4], [text.length, 4], [name.length, 2], [0, 2]]
    ends.push(numbers([0x02014B50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), name)
    parts.push(numbers([0x04034B50, 4], ...about), name, text)
    offset += 30 + name.length + text.length
  }
  const size = ends.reduce((n, e) => n + e.length, 0)
  return new Blob([...parts, ...ends, numbers([0x06054B50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])] as BlobPart[], { type: 'application/zip' })
}
export function download(s: { name: string, changedAt: number, allFiles: SizedFile[] }): void {
  const url = URL.createObjectURL(zipOf(s.name, s.allFiles, new Date(s.changedAt)))
  Object.assign(document.createElement('a'), { href: url, download: `${s.name}.zip` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// The first half of an import: what the browser reads from the disk.

const MOST = { files: 1000, text: 6_000_000 }
export const TOO_LARGE = 'This folder is too large to be a skill. Nothing was sent.'
export interface Chosen { files: CheckSkillRequest['files'], /** node_modules was there. */ modules: boolean, /** Hidden files that are not even named. */ more: number }

/** The files as the server wants to see them, or in words why this can be no skill. Hidden files are never read. */
export async function readChosen(list: readonly File[]): Promise<Chosen | string> {
  // Without the top folder. A single file has no folder.
  const all = list.map(file => { const path = file.webkitRelativePath.split('/').slice(1); return { file, parts: path.length ? path : [file.name], alone: !path.length } })
  const kept = all.filter(f => !f.parts.includes('node_modules'))
  const isHidden = (f: typeof all[number]) => !f.alone && f.parts.some(p => p.startsWith('.'))
  const hidden = kept.filter(isHidden)
  const others = kept.filter(f => !isHidden(f))
  if (others.length > MOST.files) return TOO_LARGE
  if (!others.length) return 'There is no file in this folder that a skill can have.'
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  const files: Chosen['files'] = hidden.slice(0, MOST.files).map(f => ({ path: f.parts.join('/'), size: f.file.size, text: null }))
  let total = 0
  for (const { file, parts } of others) {
    let text: string | null = null
    if (file.size <= MAX.total) {
      const read = await file.arrayBuffer()
      try { text = decoder.decode(read) } catch { /* Not UTF-8, so it is no text. */ }
    }
    if (text !== null) total += file.size
    if (total > MOST.text) return TOO_LARGE
    files.push({ path: parts.join('/'), size: file.size, text })
  }
  return { files, modules: kept.length < all.length, more: Math.max(0, hidden.length - MOST.files) }
}
