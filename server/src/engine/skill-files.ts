// What a skill is: a folder of text files in the open Agent Skills format. This file only reads and checks. It saves nothing
// and knows no database, because every text in here can come from a stranger.
import { isMap, isScalar, parseDocument, stringify, visit, type Pair, type Scalar } from 'yaml'
import type { RemovedCharacters, SettingKind, SkillDraft, SkillFile, SkillNeed, SkillSetting } from '../api-types.ts'
import { OwnerError } from './errors.ts'

export const MAIN = 'SKILL.md'
export const FORM = 'corpo.json'
export const MAX = { main: 64_000, head: 16_000, files: 100, total: 1_000_000, path: 200, name: 64, description: 1024, settings: 10, label: 60, line: 200, /** Of a setting of kind text. A list of addresses must fit. */ value: 2000, number: 1_000_000, choices: 10 } as const

export const sizeOf = (text: string): number => Buffer.byteLength(text, 'utf8')
const isOwnFile = (path: string): boolean => path === MAIN || path === FORM
const place = (path: string): number => path === MAIN ? 0 : path === FORM ? 1 : 2
/** SKILL.md, then corpo.json, then the others by path. */
export const inOrder = (a: { path: string }, b: { path: string }): number => place(a.path) - place(b.path) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)
export const othersOf = (files: readonly SkillFile[]): SkillFile[] => files.filter(f => !isOwnFile(f.path))
export const textOf = (files: readonly SkillFile[], path: string): string | undefined => files.find(f => f.path === path)?.text

// Characters that nobody can see. They can hide orders to an agent, so no text keeps them.

const isJoiner = (c: number) => c === 0x200c || c === 0x200d
const isSelector = (c: number) => c >= 0xfe00 && c <= 0xfe0f
const isHidden = (c: number) => (c < 0x20 && c !== 9 && c !== 10 && c !== 13) || (c >= 0x7f && c <= 0x9f) || c === 0xad || c === 0x34f || c === 0x61c || c === 0x115f || c === 0x1160 || (c >= 0x180b && c <= 0x180f) || c === 0x3164 || c === 0xffa0 || c === 0x200b || c === 0x200e || c === 0x200f
  || (c >= 0x202a && c <= 0x202e) || (c >= 0x2060 && c <= 0x2069) || c === 0xfeff || (c >= 0xe0000 && c <= 0xe01ef)
const isSpace = (c: number) => c === 0x20 || (c >= 9 && c <= 13) || c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000
const isVisible = (c: number) => c >= 0 && !isHidden(c) && !isSpace(c) && !isJoiner(c) && !isSelector(c)

/**
 * The text without them, and how many there were. Emoji and words in Persian or Hindi need some, so a joiner stays between
 * two letters of such a script, and one variation selector stays after what it changes. Cleaning a clean text changes nothing.
 */
export function clean(text: string): { text: string; count: number } {
  const kept: string[] = []
  let from = 0
  let before = -1
  let count = 0
  for (let i = 0; i < text.length;) {
    const c = text.codePointAt(i)!
    const end = i + (c > 0xffff ? 2 : 1)
    const next = isJoiner(c) ? text.codePointAt(end) ?? -1 : -1
    const stays = isJoiner(c) ? before > 0x7f && (isVisible(before) || isSelector(before)) && next > 0x7f && isVisible(next) : isSelector(c) ? isVisible(before) : !isHidden(c)
    if (stays) before = c
    else {
      if (i > from) kept.push(text.slice(from, i))
      from = end
      count++
    }
    i = end
  }
  return count ? { text: `${kept.join('')}${text.slice(from)}`, count } : { text, count }
}
/** Half of a character. UTF-8 cannot hold it, so it would not come back as it was. */
const isText = (text: string): boolean => !/\p{Cs}/u.test(text)
/** For a value that was written with escapes, such as "\u200b". The file shows them, but the value would hide them again. */
const seen = (value: string): string => clean(value.replace(/\p{Cs}/gu, '\ufffd')).text
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

// Paths. They are names in the database and never lead to the disk, but the owner can download them as a folder.

const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Variation_Selector}]/u

/** Why this path cannot be in a skill. */
function wrongPath(path: string): string | undefined {
  if (path.length > MAX.path) return `A path may have ${MAX.path} characters.`
  // Also the ways to write a dot or a slash that another program could read as the plain one.
  const plain = path.normalize('NFKC').replace(/%2e/gi, '.').replace(/%2f/gi, '/').replace(/%5c/gi, '\\')
  if (/^[/\\]|^[a-z]:/i.test(plain) || plain.split(/[/\\]/).some(p => /^\s*\.\.[\s.]*$/.test(p))) return 'The file must stay in the folder of the skill.'
  if (!isText(path) || UNSEEN.test(path) || clean(path).count) return 'The path has a character that nobody can see.'
  if (path.includes('\\')) return 'Use / between the parts of a path.'
  if (path.split('/').some(p => p.trim() === '' || p === '.')) return 'A part of the path is empty.'
  return undefined
}
/** Both files have a meaning of their own, so nothing else may look like them. */
const wrongSpelling = (path: string): string | undefined => {
  const own = [MAIN, FORM].find(o => path.split('/').at(-1)!.toLowerCase() === o.toLowerCase())
  return own && path !== own ? `${own} must be at the top of the folder and be spelled like this.` : undefined
}
const isHiddenFile = (path: string): boolean => path.split('/').some(p => p.startsWith('.'))
const sameName = (path: string): string => path.normalize('NFC').toLowerCase()
function twice(files: readonly { path: string }[]): string | undefined {
  const names = new Set<string>()
  return files.find(f => names.size === names.add(sameName(f.path)).size)?.path
}
const tooLarge = (bytes: number): string => `${bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.ceil(bytes / 1000)} KB`}, and a skill may have 1 MB in total`
const refuse = (message: string, path?: string): never => { throw new OwnerError('bad_input', path === undefined ? message : `${JSON.stringify(path.slice(0, MAX.path))}: ${message}`) }

export interface RawFile { path: string; size: number; text: string | null }
export interface Sorted { files: SkillFile[]; removed: RemovedCharacters[]; leftOut: { path: string; why: string }[] }

/** Cleans what came in and leaves out what a skill cannot have. A path that leaves the folder refuses all of it. `alone`: a single file counts as SKILL.md. */
export function sortFiles(raw: readonly RawFile[], alone: boolean): Sorted {
  const leftOut: Sorted['leftOut'] = []
  const removed: RemovedCharacters[] = []
  const texts: SkillFile[] = []
  for (const f of raw) {
    const wrong = wrongPath(f.path)
    if (wrong) refuse(wrong, f.path)
  }
  for (const f of alone && raw.length === 1 ? [{ ...raw[0]!, path: MAIN }] : raw) {
    const wrong = wrongSpelling(f.path)
    if (isHiddenFile(f.path)) leftOut.push({ path: f.path, why: 'a hidden file' })
    else if (wrong) refuse(wrong, f.path)
    else if (f.text === null && f.size > MAX.total) leftOut.push({ path: f.path, why: tooLarge(f.size) })
    else if (f.text === null || !isText(f.text)) leftOut.push({ path: f.path, why: 'not a text file' })
    else {
      const { text, count } = clean(f.text)
      texts.push({ path: f.path, text })
      if (count) removed.push({ path: f.path, count })
    }
  }
  const same = twice(texts)
  if (same !== undefined) refuse('There is another file with this name, or one that differs only in capitals.', same)
  const files: SkillFile[] = []
  let total = 0
  for (const f of texts.sort(inOrder)) {
    const size = sizeOf(f.text)
    const why = total + size > MAX.total ? tooLarge(size) : files.length === MAX.files ? 'a skill can have 100 files' : undefined
    if (why) { leftOut.push({ path: f.path, why }); continue }
    total += size
    files.push(f)
  }
  return { files, removed: removed.filter(r => files.some(f => f.path === r.path)).sort(inOrder), leftOut }
}

// The head of SKILL.md. Only its name and description mean something here. Everything else stays as it is.

export interface Skill {
  name: string
  /** One line. */
  description: string
  body: string
  /** From "allowed-tools". They give no rights. */
  tools: string[]
  settings: SkillSetting[]
  /** The text of corpo.json while it cannot be read, and why. */
  broken: string | null
  problem: string | null
}
type Wrong = { wrong: string }

interface Parts { start: string; head: string; end: string; /** Empty lines before the body. */ gap: string; body: string }
/** The pieces of SKILL.md. Put together they are the same text again. */
function split(text: string): Parts | Wrong {
  const start = /^---[ \t]*\r?\n/.exec(text)?.[0]
  if (!start) return { wrong: 'SKILL.md must start with a line --- and then the name and the description.' }
  const close = /(?<=\n)---[ \t]*(?:\r?\n|$)/g
  close.lastIndex = start.length
  const end = close.exec(text)
  if (!end) return { wrong: 'The head of SKILL.md has no end. It needs a second line --- below the description.' }
  const rest = text.slice(end.index + end[0].length)
  const gap = /^(?:\r?\n)*/.exec(rest)![0]
  return { start, head: text.slice(start.length, end.index), end: end[0], gap, body: rest.slice(gap.length) }
}
/** SKILL.md without its head. For texts that were saved, so they are known to be good. */
export function bodyOf(main: string): string {
  const parts = split(main)
  return 'wrong' in parts ? '' : parts.body
}

/** The parser is told to follow nothing: an alias can grow without end, and a tag can mean anything. */
const YAML = { schema: 'core', uniqueKeys: true, prettyErrors: false, logLevel: 'error' } as const
interface Head { name: string; description: string; tools: string[]; /** Where a value stands in the head. */ at(key: string): [from: number, to: number]; /** Written as {a: b}. */ flow: boolean }

function readHead(head: string): Head | Wrong {
  if (sizeOf(head) > MAX.head) return { wrong: 'The head of SKILL.md may have 16 KB.' }
  // Its first line is the second one of the file.
  const lineAt = (at: number) => head.slice(0, at).split('\n').length + 1
  let map
  try {
    const doc = parseDocument(head, YAML)
    const [error] = doc.errors
    if (error?.code === 'DUPLICATE_KEY') return { wrong: `The head of SKILL.md has the same key twice, in line ${lineAt(error.pos[0])}.` }
    if (error) return { wrong: `The head of SKILL.md cannot be read from line ${lineAt(error.pos[0])} on. A text with a colon needs quotes around it.` }
    let special = false
    visit(doc, { Alias() { special = true }, Node(_key, node) { if ((node as { tag?: string }).tag !== undefined) special = true } })
    if (special || doc.warnings.length) return { wrong: 'The head of SKILL.md uses an alias (*) or a tag (!). Write the values out.' }
    map = doc.contents
  } catch {
    // Such as too many levels for the parser.
    return { wrong: 'The head of SKILL.md cannot be read.' }
  }
  if (!isMap(map)) return { wrong: 'The head of SKILL.md must have a name and a description, each in its own line.' }
  const pair = (key: string) => map.items.find((p: Pair) => isScalar(p.key) && p.key.value === key)
  const value = (key: string): unknown => { const v = pair(key)?.value; return isScalar(v) ? v.value : undefined }
  const [name, description] = [value('name'), value('description')]
  if (typeof name !== 'string') return { wrong: 'The head of SKILL.md needs a name that is a text.' }
  if (typeof description !== 'string') return { wrong: 'The head of SKILL.md needs a description that is a text.' }
  const wrong = wrongName(name) ?? wrongDescription(oneLine(seen(description)))
  if (wrong) return { wrong }
  const allowed = pair('allowed-tools')?.value
  const list = isScalar(allowed) ? [allowed.value] : allowed && typeof allowed === 'object' && 'items' in allowed ? (allowed.items as unknown[]).map(i => isScalar(i) ? i.value : undefined) : []
  return {
    name, description: oneLine(seen(description)), flow: map.flow === true,
    // "Bash(git add:*)" asks for Bash.
    tools: [...new Set(list.flatMap(t => typeof t === 'string' ? seen(t).replace(/\([^()]*\)/g, ' ').split(/[\s,()]+/).filter(Boolean) : []))].slice(0, MAX.files).map(t => t.slice(0, MAX.name)),
    at: key => { const [from, to] = (pair(key)!.value as Scalar).range!; return [from, to] },
  }
}

const wrongName = (name: string): string | undefined => name === '' ? 'Give the skill a name.'
  : name.length > MAX.name || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) ? 'The name may have small letters, digits and single dashes, up to 64, such as tone-of-voice.'
  // The pages of the app use these two as addresses.
  : name === 'new' || name === 'import' ? 'Corpo needs this name itself. Choose another one.' : undefined
const wrongDescription = (text: string): string | undefined => text === '' ? 'Say what the skill does and when to use it.' : text.length > MAX.description ? 'The description may have 1,024 characters.' : undefined

/** Puts new values for the name and the description into the head and touches nothing else, also no comment. */
function changeHead(parts: Parts, was: Head, now: { name: string; description: string }): string {
  let { head } = parts
  const changes = (['name', 'description'] as const).filter(k => now[k] !== was[k]).map(k => ({ at: was.at(k), text: valueText(now[k], was.flow) }))
  for (const { at: [from, to], text } of changes.sort((a, b) => b.at[0] - a.at[0])) {
    const old = head.slice(from, to)
    // A text over several lines ends with its line break.
    head = `${head.slice(0, from)}${text}${old.slice(old.trimEnd().length)}${head.slice(to)}`
  }
  return head
}
function valueText(value: string, flow = false): string {
  const plain = stringify(value, { lineWidth: 0 }).trimEnd()
  return flow || plain.includes('\n') ? JSON.stringify(value) : plain
}

// corpo.json: the settings.

const KINDS: readonly SettingKind[] = ['text', 'number', 'choice', 'yes or no']
const isLine = (text: string, max: number, min = 1): boolean => text.length >= min && text.length <= max && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)
/** Whether an agent can have this value. Also asked for values that were saved for an older version of the skill. */
export function fits(s: SkillSetting, value: string): boolean {
  if (s.kind === 'text') return isLine(value, MAX.value, 0)
  if (s.kind === 'number') return /^(?:0|[1-9]\d{0,6})$/.test(value) && Number(value) <= MAX.number
  return s.kind === 'choice' ? s.choices.includes(value) : value === 'yes' || value === 'no'
}

function readSettings(list: readonly unknown[]): { settings: SkillSetting[] } | { wrong: string; /** Counted from 0. */ nr: number } {
  const settings: SkillSetting[] = []
  for (const [nr, item] of list.entries()) {
    const x = Object(item) as Partial<Record<keyof SkillSetting, unknown>>
    const no = (wrong: string) => ({ wrong, nr })
    if (nr === MAX.settings) return no('is one too many. A skill can have 10.')
    if (typeof x.id !== 'string' || x.id.length > MAX.label || !/^[a-z0-9-]+$/.test(x.id)) return no('needs an id of small letters, digits and dashes.')
    if (settings.some(s => s.id === x.id)) return no('has the id of another setting.')
    if (typeof x.label !== 'string' || !isLine(seen(x.label).trim(), MAX.label)) return no('needs a label of up to 60 characters.')
    const kind = KINDS.find(k => k === x.kind)
    if (!kind) return no('needs a kind: text, number, choice, or yes or no.')
    const choices = kind !== 'choice' ? [] : Array.isArray(x.choices) ? x.choices.map(c => typeof c === 'string' ? seen(c).trim() : '') : []
    if (kind === 'choice' && (choices.length < 2 || choices.length > MAX.choices || new Set(choices).size < choices.length || choices.some(c => !isLine(c, MAX.line)))) return no('needs 2 to 10 different choices.')
    const s: SkillSetting = { id: x.id, label: seen(x.label).trim(), kind, value: typeof x.value === 'string' ? seen(x.value).trim() : '', choices }
    if (typeof x.value !== 'string' || !fits(s, s.value)) return no({ text: 'needs a value: one line of up to 2,000 characters.', number: 'needs a value: a whole number up to 1,000,000, in quotes.', choice: 'needs a value that is one of its choices.', 'yes or no': 'needs the value "yes" or "no".' }[kind])
    settings.push(s)
  }
  return { settings }
}

/** The line in which JSON stops making sense. Its message has one only for some mistakes, so else the first lines that cannot be the start of any JSON are searched for. */
function brokenLine(text: string, message: string): number {
  const said = /\(line (\d+) column \d+\)$/.exec(message)?.[1]
  if (said) return Number(said)
  const ends = [...text.matchAll(/\n|$/g)].map(m => m.index)
  const canGoOn = (nr: number): boolean => {
    const part = text.slice(0, ends[nr])
    try { JSON.parse(part) } catch (e) {
      const at = /at position (\d+)/.exec(String((e as Error).message))?.[1]
      return at === undefined ? (e as Error).message.startsWith('Unexpected end') : Number(at) >= part.length
    }
    return true
  }
  let [good, bad] = [-1, ends.length - 1]
  while (bad - good > 1) {
    const middle = Math.floor((good + bad) / 2)
    if (canGoOn(middle)) good = middle
    else bad = middle
  }
  return bad + 1
}
/** The line in which each setting starts. The text is known to be good JSON. */
function settingLines(text: string): number[] {
  let lines: number[] = []
  let [line, depth, last] = [1, 0, '']
  for (const [t] of text.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"|[[\]{}\n]|[^\s"[\]{},:]+/g)) {
    if (t === '\n') { line++; continue }
    const closes = t === ']' || t === '}'
    if (depth === 1 && t === '[') lines = last === '"settings"' ? [] : lines
    if (depth === 2 && last === '"settings"' && !closes) lines.push(line)
    if (depth === 1 && !closes && t !== '[' && t !== '{') last = t
    depth += closes ? -1 : t === '[' || t === '{' ? 1 : 0
  }
  return lines
}

export function readForm(text: string): { settings: SkillSetting[] } | Wrong {
  let all: unknown
  try { all = JSON.parse(text) } catch (e) {
    return { wrong: `corpo.json cannot be read from line ${brokenLine(text, String((e as Error).message))} on. Look there for a missing comma, or at the end of the line before.` }
  }
  const list = all !== null && typeof all === 'object' && Object.hasOwn(all, 'settings') ? (all as { settings: unknown }).settings : undefined
  if (!Array.isArray(list)) return { wrong: 'corpo.json has no list with the name "settings".' }
  const read = readSettings(list)
  if ('settings' in read) return read
  const line = settingLines(text)[read.nr]
  return { wrong: `Setting ${read.nr + 1} in corpo.json${line ? `, in line ${line},` : ''} ${read.wrong}` }
}
const formText = (settings: readonly SkillSetting[]): string =>
  `{\n  "settings": [\n${settings.map(({ choices, ...s }) => `    ${JSON.stringify(s.kind === 'choice' ? { ...s, choices } : s)}`).join(',\n')}\n  ]\n}\n`

/** What the files say, or why they are no skill. A corpo.json that cannot be read is no reason: the skill works without settings. */
export function readSkill(files: readonly SkillFile[]): Skill | Wrong {
  const main = textOf(files, MAIN)
  if (main === undefined) return { wrong: 'There is no SKILL.md in this folder.' }
  if (sizeOf(main) > MAX.main) return { wrong: 'SKILL.md may have 64 KB. Move a part into another file.' }
  const parts = split(main)
  if ('wrong' in parts) return parts
  const head = readHead(parts.head)
  if ('wrong' in head) return head
  if (!parts.body.trim()) return { wrong: 'Write what the agent should do, below the head of SKILL.md.' }
  return { name: head.name, description: head.description, tools: head.tools, body: parts.body, ...formOf(files) }
}
/** The settings alone, without reading SKILL.md. */
export function formOf(files: readonly SkillFile[]): Pick<Skill, 'settings' | 'broken' | 'problem'> {
  const form = textOf(files, FORM)
  const read = form === undefined ? { settings: [] } : readForm(form)
  return 'wrong' in read ? { settings: [], broken: form!, problem: read.wrong } : { settings: read.settings, broken: null, problem: null }
}

/** The last check before files are saved, whatever way they came. */
export function mustBeSkill(files: readonly SkillFile[]): Skill {
  for (const { path, text } of files) {
    const wrong = wrongPath(path) ?? wrongSpelling(path) ?? (isHiddenFile(path) ? 'A hidden file cannot be in a skill.' : undefined)
    if (wrong) refuse(wrong, path)
    if (!isText(text)) refuse('This is not a text file.', path)
    if (clean(text).count) refuse('The text has characters that nobody can see.', path)
  }
  const same = twice(files)
  if (same !== undefined) refuse('There is already a file with this name.', same)
  if (files.length > MAX.files) refuse('A skill can have 100 files.')
  if (files.reduce((sum, f) => sum + sizeOf(f.text), 0) > MAX.total) refuse('A skill may have 1 MB in total.')
  const skill = readSkill(files)
  return 'wrong' in skill ? refuse(skill.wrong) : skill
}

/** The files of a draft. What it leaves as it was keeps every byte: the head, the body, and corpo.json. */
export function filesOfDraft(draft: SkillDraft, old: readonly SkillFile[]): { skill: Skill; files: SkillFile[]; removed: RemovedCharacters[] } {
  const counts = new Map<string, number>()
  const cleaned = (path: string, text: string): string => {
    if (!isText(text)) refuse('This is not a text file.', path)
    const c = clean(text)
    if (c.count) counts.set(path, (counts.get(path) ?? 0) + c.count)
    return c.text
  }
  const name = cleaned(MAIN, draft.name).trim()
  const description = oneLine(cleaned(MAIN, draft.description))
  const body = cleaned(MAIN, draft.body)
  const wrong = wrongName(name) ?? wrongDescription(description) ?? (body.trim() ? undefined : 'Write what the agent should do.')
  if (wrong) refuse(wrong)

  const main = textOf(old, MAIN)
  const parts = main === undefined ? undefined : split(main)
  const head = parts && !('wrong' in parts) ? readHead(parts.head) : undefined
  const files: SkillFile[] = [{
    path: MAIN,
    text: parts && head && !('wrong' in parts) && !('wrong' in head) ? `${parts.start}${changeHead(parts, head, { name, description })}${parts.end}${parts.gap}${body}`
      : `---\nname: ${valueText(name)}\ndescription: ${valueText(description)}\n---\n\n${body}`,
  }]

  if (draft.broken !== null) files.push({ path: FORM, text: cleaned(FORM, draft.broken) })
  else {
    const line = (text: string) => cleaned(FORM, text).trim()
    const settings = withIds(draft.settings.map(s => ({ id: s.id, label: line(s.label), kind: s.kind, value: line(s.value), choices: s.kind === 'choice' ? s.choices.map(line) : [] })))
    const read = readSettings(settings)
    if ('wrong' in read) refuse(`Setting ${read.nr + 1} ${read.wrong}`)
    const was = formOf(old)
    const form = textOf(old, FORM)
    if (form !== undefined && was.broken === null && JSON.stringify(was.settings) === JSON.stringify(settings)) files.push({ path: FORM, text: form })
    else if (settings.length) files.push({ path: FORM, text: formText(settings) })
  }

  for (const f of draft.files) {
    if (isOwnFile(f.path)) refuse('There is already a file with this name.', f.path)
    files.push({ path: f.path, text: cleaned(f.path, f.text) })
  }
  const skill = mustBeSkill(files)
  // The new values were written into a text by a stranger, so what comes out of it is compared.
  if (skill.name !== name || skill.description !== description) refuse('The head of SKILL.md is written in a way that cannot be changed here. Import the skill again with the new name or description.')
  return { skill, files: files.sort(inOrder), removed: [...counts].map(([path, count]) => ({ path, count })).sort(inOrder) }
}
/** A new setting gets its id from its label. */
function withIds(settings: SkillSetting[]): SkillSetting[] {
  const taken = new Set(settings.map(s => s.id))
  return settings.map(s => {
    if (s.id) return s
    const word = s.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, MAX.label - 4) || 'setting'
    let id = word
    for (let n = 2; taken.has(id); n++) id = `${word}-${n}`
    taken.add(id)
    return { ...s, id }
  })
}

// What Corpo cannot do yet.

const PROGRAMS: Readonly<Record<string, string>> = { py: 'Python', sh: 'a shell', bash: 'a shell', js: 'Node', mjs: 'Node', cjs: 'Node', ts: 'Node', rb: 'Ruby', pl: 'Perl', php: 'PHP' }
/** `known`: the tools that Corpo has. It gives no rights and blocks nothing. */
export const needsOf = (files: readonly { path: string }[], tools: readonly string[], known: ReadonlySet<string>): SkillNeed[] => [
  ...files.flatMap((f): SkillNeed[] => {
    const end = /\.([a-z]+)$/i.exec(f.path)?.[1]?.toLowerCase() ?? ''
    return Object.hasOwn(PROGRAMS, end) ? [{ kind: 'program', name: PROGRAMS[end]!, path: f.path }] : []
  }),
  ...tools.filter(t => !known.has(t)).map((name): SkillNeed => ({ kind: 'tool', name, path: null })),
]
