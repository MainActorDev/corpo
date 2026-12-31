// The skills of the sample company and everything that can be done with them. In the app this is the work of the server.
import { computed, reactive, ref } from 'vue'
import { announce } from '@web/state/announce'
import { openedThisWeek, sampleNow, sampleSkills, type Field, type Kind, type Skill, type TextOf, type Use, type Version } from './data.ts'

export type { Field, Kind, Skill, TextOf, Use, Version }
export { openedThisWeek, sampleImport, sampleNow } from './data.ts'
export const OWNER = 'Sam'
export const MAX = { main: 64_000, files: 100, total: 1_000_000, fields: 10, always: 60_000 }

export const sample = ref<'full' | 'empty'>('full')
export const skills = reactive<Skill[]>([])
export const byName = (name?: string) => skills.find(s => s.name === name)
export const byId = (id: string) => skills.find(s => s.id === id)
export const nowOf = (s: Skill): Version => s.versions[0]!

/** What is ticked on the page Hire. */
export const hireSkills = reactive<Record<string, Use>>({})
export function reset(to: 'full' | 'empty', hiring: boolean) {
  sample.value = to
  skills.splice(0, skills.length, ...to === 'full' ? sampleSkills() : [])
  for (const k of Object.keys(hireSkills)) delete hireSkills[k]
  if (hiring && to === 'full')
    Object.assign(hireSkills, { 'tone-of-voice': { on: true, when: 'always', values: {} }, 'landing-page-copy': { on: true, when: 'fits', values: {} } })
}
export const skillNames = (uses: Record<string, Use>) => skills.filter(s => uses[s.id]?.on).map(s => s.name).join(', ')
export function giveHired(agent: string) {
  for (const s of skills) if (hireSkills[s.id]?.on) s.uses[agent] = JSON.parse(JSON.stringify(hireSkills[s.id]))
  for (const k of Object.keys(hireSkills)) delete hireSkills[k]
}

// One skill as files

export const sizeOf = (text: string) => new TextEncoder().encode(text).length
export const mainText = (name: string, v: Pick<Version, 'description' | 'body'>) => `---\nname: ${name}\ndescription: ${v.description}\n---\n\n${v.body}`
const kindNames: Record<Kind, string> = { text: 'text', number: 'number', choice: 'choice', yesno: 'yes or no' }
export const kinds = [['text', 'Text'], ['number', 'Number'], ['choice', 'Choice'], ['yesno', 'Yes or no']] as const
export const formText = (form: Field[]) => `{\n  "settings": [\n${form.map(f => `    ${JSON.stringify({ id: f.id, label: f.label, kind: kindNames[f.kind], value: f.value, ...f.kind === 'choice' ? { choices: f.choices } : {} })}`).join(',\n')}\n  ]\n}\n`
export const filesOf = (name: string, v: Version): TextOf[] => [
  { path: 'SKILL.md', text: mainText(name, v) }, ...v.files,
  ...v.broken !== null ? [{ path: 'corpo.json', text: v.broken }] : v.form.length ? [{ path: 'corpo.json', text: formText(v.form) }] : [],
]
/** Reads corpo.json, or says where it is wrong. */
export function readForm(text: string): { form: Field[] } | { problem: string } {
  let all: unknown
  try { all = JSON.parse(text) }
  catch (e) {
    const m = String((e as Error).message)
    const at = /line (\d+)/.exec(m)?.[1] ?? (/position (\d+)/.exec(m) ? String(text.slice(0, Number(/position (\d+)/.exec(m)![1])).split('\n').length) : '')
    return { problem: at ? `corpo.json cannot be read from line ${at} on. Look there for a missing comma, or at the end of the line before.` : 'corpo.json cannot be read.' }
  }
  const list = (all as { settings?: unknown })?.settings
  if (!Array.isArray(list)) return { problem: 'corpo.json has no list with the name "settings".' }
  if (list.length > MAX.fields) return { problem: `corpo.json has ${list.length} settings. A skill can have ${MAX.fields}.` }
  const form: Field[] = []
  for (const x of list as Record<string, unknown>[]) {
    const kind = (Object.keys(kindNames) as Kind[]).find(k => kindNames[k] === x.kind)
    if (typeof x.id !== 'string' || typeof x.label !== 'string' || !kind) return { problem: `Setting ${form.length + 1} in corpo.json needs an id, a label and a kind: text, number, choice, or yes or no.` }
    form.push({ id: x.id, label: x.label, kind, value: String(x.value ?? ''), choices: Array.isArray(x.choices) ? x.choices.map(String) : [] })
  }
  return { form }
}
export const problemOf = (s: Skill) => {
  const { broken } = nowOf(s)
  const read = broken === null ? null : readForm(broken)
  return read && 'problem' in read ? read.problem : ''
}

/** "opened 2 times this week" */
export const openedWord = (id: string) => { const n = openedThisWeek(id); return n === 0 ? 'not opened this week' : n === 1 ? 'opened once this week' : `opened ${n} times this week` }

/** The programs that a skill brings and that Corpo cannot run. */
const programs: Record<string, string> = { py: 'Python', sh: 'a shell', js: 'Node', ts: 'Node' }
export const needsOf = (files: TextOf[]): [program: string, path: string][] => files.flatMap(f => { const p = programs[f.path.split('.').at(-1)!]; return p ? [[p, f.path] as [string, string]] : [] })

// Who uses it

export const usedBy = (s: Skill) => Object.entries(s.uses).filter(([, u]) => u.on).map(([id]) => id)
export const useOf = (s: Skill, agent: string): Use => s.uses[agent] ?? { on: false, when: 'fits', values: {} }
export const valueOf = (u: Use, f: Field) => u.values[f.id] ?? f.value
export const alwaysOf = (agent: string) => skills.filter(s => s.uses[agent]?.on && s.uses[agent].when === 'always').reduce((n, s) => n + nowOf(s).body.length, 0)
/** Changes how one agent uses it. Says why not, when it does not fit. */
export function setUse(s: Skill, agent: string, change: Partial<Use>): string {
  const before = useOf(s, agent)
  const next = { ...before, ...change }
  const was = before.on && before.when === 'always'
  if (next.on && next.when === 'always' && !was && alwaysOf(agent) + nowOf(s).body.length > MAX.always)
    return `All skills that are always used may have 60,000 characters together. With this one it would be more.`
  s.uses[agent] = next
  announce('Saved')
  return ''
}

// Changes

export interface Draft { name: string, description: string, body: string, files: TextOf[], form: Field[], broken: string | null }
export const emptyDraft = (): Draft => ({ name: '', description: '', body: '', files: [], form: [], broken: null })
export const draftOf = (s: Skill): Draft => {
  const v = nowOf(s)
  return JSON.parse(JSON.stringify({ name: s.name, description: v.description, body: v.body, files: v.files, form: v.form, broken: v.broken }))
}
export interface Wrong { at: string, says: string }
export function wrongIn(d: Draft, id: string | null): Wrong | null {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.name) || d.name.length > 64) return { at: 'name', says: d.name ? 'Use small letters, digits and single dashes, such as tone-of-voice.' : 'Give the skill a name.' }
  if (['new', 'import'].includes(d.name) || skills.some(s => s.name === d.name && s.id !== id)) return { at: 'name', says: 'There is already a skill with this name.' }
  if (!d.description.trim()) return { at: 'description', says: 'Say what it does and when to use it.' }
  if (!d.body.trim()) return { at: 'body', says: 'Write what the agent should do.' }
  if (sizeOf(mainText(d.name, d)) > MAX.main) return { at: 'body', says: 'SKILL.md may have 64 KB. Move a part into another file.' }
  if (d.broken !== null) {
    const read = readForm(d.broken)
    if ('problem' in read) return { at: 'broken', says: read.problem }
  }
  for (const [i, f] of d.form.entries()) {
    if (!f.label.trim()) return { at: `form-${i}`, says: 'Give this setting a name.' }
    if (f.kind === 'choice' && f.choices.filter(Boolean).length < 2) return { at: `form-${i}`, says: 'A choice needs at least 2 words, with a comma between them.' }
    if (f.kind === 'number' && !/^\d+$/.test(f.value)) return { at: `form-${i}`, says: 'Type a whole number to start with.' }
  }
  return null
}
export function wrongPath(path: string, d: Draft): string {
  if (!path) return 'Type a name, such as examples.md.'
  if (path.startsWith('/') || path.split('/').includes('..')) return 'The file must stay in the folder of the skill.'
  if (!/^[\w.-]+(\/[\w.-]+)*$/.test(path)) return 'Use letters, digits, dots, dashes and /.'
  if (!/\.(md|txt|csv|json|html|css|ts|js|py|sh|ya?ml)$/i.test(path)) return 'Only text files, such as .md or .txt.'
  if (['skill.md', 'corpo.json', ...d.files.map(f => f.path.toLowerCase())].includes(path.toLowerCase())) return 'There is already a file with this name.'
  if (d.files.length + 2 > MAX.files) return 'A skill can have 100 files.'
  return ''
}
const slug = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const words = (list: string[]) => list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] ?? ''

/** Always a new version. The same text again makes none. */
export function save(d: Draft, id: string | null): Skill {
  const read = d.broken === null ? { form: d.form } : readForm(d.broken)
  const taken = new Set<string>()
  const form = ('form' in read ? read.form : []).map(f => {
    let own = f.id || slug(f.label) || 'setting'
    for (let n = 2; taken.has(own); n++) own = `${slug(f.label) || 'setting'}-${n}`
    taken.add(own)
    return { ...f, id: own, label: f.label.trim(), choices: f.kind === 'choice' ? f.choices.map(c => c.trim()).filter(Boolean) : [], value: f.kind === 'choice' && !f.choices.includes(f.value) ? f.choices.map(c => c.trim()).filter(Boolean)[0]! : f.value }
  })
  const next = { description: d.description.trim(), body: `${d.body.trim()}\n`, files: JSON.parse(JSON.stringify(d.files)) as TextOf[], form, broken: null }
  const old = id ? byId(id) : undefined
  if (!old) {
    const made: Skill = { id: d.name, name: d.name, uses: {}, versions: [{ nr: 1, at: sampleNow(), by: OWNER, changed: '', ...next }] }
    // A name that was used by a skill with another name now needs its own id.
    while (byId(made.id)) made.id += '-2'
    skills.push(made)
    announce(`${d.name} is saved`)
    return byId(made.id)!
  }
  const v = nowOf(old)
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const changed = [[old.name === d.name, 'name'], [v.description === next.description, 'description'], [v.body === next.body, 'text'], [same(v.files, next.files), 'files'], [same(v.form, form) && v.broken === null, 'settings']].flatMap(([is, word]) => is ? [] : [word as string])
  if (changed.length) {
    old.name = d.name
    old.versions.unshift({ nr: v.nr + 1, at: sampleNow(), by: OWNER, changed: words(changed), ...next })
    announce(`Saved as version ${v.nr + 1}`)
  }
  return old
}
export function goBack(s: Skill, nr: number) {
  const v = s.versions.find(x => x.nr === nr)!
  s.versions.unshift({ ...JSON.parse(JSON.stringify(v)) as Version, nr: nowOf(s).nr + 1, at: sampleNow(), by: OWNER, changed: `everything, back to version ${nr}` })
  announce(`Saved as version ${nowOf(s).nr}`)
}
export function remove(s: Skill) {
  skills.splice(skills.indexOf(s), 1)
  announce(`${s.name} is removed`)
}

/** The name filter above a list. */
export function useFind() {
  const text = ref('')
  return { text, found: computed(() => skills.filter(s => `${s.name} ${nowOf(s).description}`.toLowerCase().includes(text.value.trim().toLowerCase()))) }
}

// The folder as a .zip file, without compression.
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0 })
const crc = (b: Uint8Array) => (b.reduce((c, x) => table[(c ^ x) & 255]! ^ c >>> 8, 0xFFFFFFFF) ^ 0xFFFFFFFF) >>> 0
export function download(s: Skill) {
  const numbers = (...list: [n: number, size: 2 | 4][]) => new Uint8Array(list.flatMap(([n, size]) => Array.from({ length: size }, (_, i) => n >>> 8 * i & 255)))
  const [parts, ends]: [Uint8Array[], Uint8Array[]] = [[], []]
  let at = 0
  const files = filesOf(s.name, nowOf(s))
  for (const f of files) {
    const [name, text] = [new TextEncoder().encode(`${s.name}/${f.path}`), new TextEncoder().encode(f.text)]
    const about: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x5D9E, 2], [crc(text), 4], [text.length, 4], [text.length, 4], [name.length, 2], [0, 2]]
    ends.push(numbers([0x02014B50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), name)
    parts.push(numbers([0x04034B50, 4], ...about), name, text)
    at += 30 + name.length + text.length
  }
  const size = ends.reduce((n, e) => n + e.length, 0)
  const url = URL.createObjectURL(new Blob([...parts, ...ends, numbers([0x06054B50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2])] as BlobPart[], { type: 'application/zip' }))
  Object.assign(document.createElement('a'), { href: url, download: `${s.name}.zip` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
