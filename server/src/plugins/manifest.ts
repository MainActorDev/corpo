// What a plugin is, read from its files: plugin.json in the open format Agent Plugins 1.1.0, the part of Corpo in it, and its
// skills. It only reads and checks. It saves nothing and runs nothing.
import * as z from 'zod'
import type { PluginAsk, PluginNeed, PluginPermission, PluginProgram, PluginSchedule, PluginService, SkillFile } from '../api-types.ts'
import { OwnerError } from '../engine/errors.ts'
import { clean, readSkill, sortFiles } from '../engine/skill-files.ts'
import { isTime, line } from '../http/input.ts'
import { isPluginName, KEY, PAGE, PluginProblem, type PluginFile } from './folder.ts'
import { isPermission, PERMISSIONS } from './permissions.ts'
import { readMcp } from './tools/mcp.ts'
import { TOOL_NAME } from './tools/names.ts'

const SCHEMA = 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json'
const MAIN = 'plugin.json'
/** For the suggested schedule. They are the same as the limits of a task. */
export const SCHEDULE_BOUNDS = { minutes: { min: 1, max: 1440 }, dollars: { min: 0.1, max: 100 } } as const

// The open format. A wrong type is an error, and a field at the top that it does not know is only reported.

const text = z.string()
const Manifest = z.object({
  $schema: text, name: text,
  version: text.default(''), displayName: text.optional(), description: text.default(''),
  author: z.strictObject({ name: text.optional(), email: text.optional(), url: text.optional() }).optional(),
  homepage: text.optional(), repository: text.optional(), license: text.optional(), privacyPolicyUrl: text.optional(), termsOfServiceUrl: text.optional(),
  keywords: z.array(text).optional(),
  // What stands under the key of another program is not ours to judge.
  extensions: z.record(text, z.record(text, z.unknown())).default({}),
})

// The part of Corpo. Every object is strict, so that a typing mistake is found.

const file = (end: string) => z.string().regex(/^\w[\w.-]*(?:\/\w[\w.-]*)*$/, 'must be the name of a file in the folder page').endsWith(end, `must end with ${end}`)
const reason = line(200)
const isOutside = (input: string): boolean => {
  try { return new URL(input).protocol === 'https:' && new URL(input).origin === input } catch { return false }
}
const unique = <T extends z.ZodType>(item: T, keyOf: (x: z.infer<T>) => string, max: number) =>
  z.array(item).max(max, `may have ${max} entries`).refine(list => new Set(list.map(keyOf)).size === list.length, 'has an entry twice').default([])
const Part = z.strictObject({
  publisher: line(80),
  page: z.strictObject({ title: line(60), script: file('.js'), styles: unique(file('.css'), s => s, 10) }).optional(),
  data: unique(z.string().refine(isPermission, { error: i => `${JSON.stringify(String(i.input).slice(0, 60))} is nothing that Corpo can give. It knows ${Object.keys(PERMISSIONS).join(', ')}` }), p => p, 50),
  tools: unique(z.strictObject({ name: z.string().regex(TOOL_NAME, 'must start with a letter and have only letters, digits, _ and -, up to 40'), does: line(500) }), t => t.name, 20),
  needs: unique(z.strictObject({ id: z.string().refine(isPluginName, 'must be the id of a plugin'), reason }), n => n.id, 20),
  services: unique(z.strictObject({ address: z.string().max(200).refine(isOutside, 'must be only the start of an address, such as https://api.example.com'), reason, key: line(60).optional() }), s => s.address, 20),
  programs: unique(z.strictObject({ name: line(60), version: line(40), reason }), p => p.name, 20),
  schedule: z.strictObject({
    title: line(120), instructions: z.string().trim().min(1, 'must not be empty').max(4000, 'must have at most 4000 characters'),
    time: z.string().refine(isTime, 'must be a time from 00:00 to 23:59'),
    days: z.array(z.int().min(1, 'must be from 1 to 7').max(7, 'must be from 1 to 7')).min(1, 'must have at least one day').max(7).transform(days => [...new Set(days)].sort()),
    minutes: z.int('must be a whole number').min(SCHEDULE_BOUNDS.minutes.min, 'must be at least 1').max(SCHEDULE_BOUNDS.minutes.max, 'must be at most 1440'),
    dollars: z.number().min(SCHEDULE_BOUNDS.dollars.min, 'must be at least 0.1').max(SCHEDULE_BOUNDS.dollars.max, 'must be at most 100'),
  }).optional(),
})

export interface PluginSkill { name: string; description: string; files: SkillFile[] }
/** What Corpo keeps of a plugin.json. An installed plugin has it in the database, so a new field needs a value for older rows. */
export interface PluginFacts {
  id: string; name: string; version: string; about: string; publisher: string | null
  page: { title: string; script: string; styles: string[] } | null
  /** Empty without a program, so nothing is asked for what does not run. */
  tools: { name: string; does: string }[]
  /** The script with the tools, such as server/main.js. Null when Corpo starts none. */
  program: { script: string } | null
  data: PluginPermission[]; needs: Pick<PluginNeed, 'id' | 'reason'>[]; services: PluginService[]; programs: PluginProgram[]; schedule: PluginSchedule | null
  notRun: string[]; notes: string[]
}
export interface PluginParts { facts: PluginFacts; skills: PluginSkill[] }

export function textOf(f: PluginFile): string | null {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(f.content) } catch { return null }
}
/** A text of the open format may hold anything. This is one line of it that can be shown. */
export const shown = (input: string, max: number): string => clean(input.replace(/\p{Cs}/gu, '')).text.replace(/\s+/g, ' ').trim().slice(0, max)

const fieldOf = (path: readonly PropertyKey[]): string => path.map(p => typeof p === 'number' ? `entry ${p + 1}` : String(p)).join(' > ')
function parse<T extends z.ZodType>(schema: T, value: unknown, at: readonly PropertyKey[] = []): z.infer<T> {
  const read = schema.safeParse(value)
  if (read.success) return read.data
  throw new PluginProblem(MAIN, read.error.issues.slice(0, 5).flatMap(i => i.code === 'unrecognized_keys' ? i.keys.map(k => `there is no field ${JSON.stringify(fieldOf([...at, ...i.path, shown(k, 60)]))}`)
    : [`the field ${JSON.stringify(shown(fieldOf([...at, ...i.path]), 200))} is not right: ${i.message}`]).join('; '))
}

/** One skill that is not right is left out and named, as the open format asks. The others still come. */
function readSkills(files: readonly PluginFile[], notes: string[]): PluginSkill[] {
  const folders = new Set(files.flatMap(f => /^skills\/([^/]+)\/SKILL\.md$/.exec(f.path)?.[1] ?? []))
  return [...folders].flatMap((folder): PluginSkill[] => {
    const leaveOut = (why: string) => { notes.push(`The skill ${folder} is left out. ${why}`); return [] }
    const start = `skills/${folder}/`
    try {
      const sorted = sortFiles(files.filter(f => f.path.startsWith(start)).map(f => ({ path: f.path.slice(start.length), size: f.content.length, text: textOf(f) })), false)
      const skill = readSkill(sorted.files)
      if ('wrong' in skill) return leaveOut(skill.wrong)
      if (skill.name !== folder) return leaveOut('Its name must be the name of its folder.')
      for (const l of sorted.leftOut) notes.push(`The file ${start}${l.path} is left out: ${l.why}.`)
      for (const r of sorted.removed) notes.push(`${r.count} ${r.count === 1 ? 'character' : 'characters'} that nobody can see were taken out of ${start}${r.path}.`)
      return [{ name: skill.name, description: skill.description, files: sorted.files }]
    } catch (e) {
      if (e instanceof OwnerError) return leaveOut(e.message)
      throw e
    }
  })
}

/** What a plugin with tools asks for and does not get yet. Without tools nothing would use it, and nothing has to be said. */
const notYet = (services: readonly PluginService[], programs: readonly PluginProgram[]): string[] => [
  ...services.filter(s => s.key !== null).map(s => `Corpo cannot do this yet: use the key ${JSON.stringify(s.key)} for ${s.address}. Its tools get no key, and they cannot reach this address.`),
  ...services.filter(s => s.key === null && new URL(s.address).port !== '').map(s => `Corpo cannot do this yet: reach ${s.address}. Its tools can reach only the normal port of an address.`),
  ...programs.map(p => `Corpo cannot do this yet: run the program ${p.name}. Its tools do without it.`),
]

/** Throws a PluginProblem. `taken`: the ids of the plugins in the code. */
export function readPlugin(files: readonly PluginFile[], taken: readonly string[]): PluginParts {
  const main = files.find(f => f.path === MAIN)
  if (!main) throw new PluginProblem(MAIN, 'It is not there.')
  let json: unknown
  try { json = JSON.parse(textOf(main) ?? '') } catch { throw new PluginProblem(MAIN, 'This is not JSON.') }
  if (json === null || typeof json !== 'object' || Array.isArray(json)) throw new PluginProblem(MAIN, 'It must hold one object.')
  const m = parse(Manifest, json)
  if (m.$schema !== SCHEMA) throw new PluginProblem(MAIN, `Corpo knows only version 1.1.0 of the format, so the field "$schema" must be ${SCHEMA}`)
  if (!isPluginName(m.name)) throw new PluginProblem(MAIN, 'The field "name" may have small letters, digits, single dashes and single dots, up to 64, and starts and ends with a letter or digit.')
  if (taken.includes(m.name)) throw new PluginProblem(MAIN, `The name ${m.name} belongs to a plugin of Corpo itself.`)
  const notes = Object.keys(json).filter(k => !Object.hasOwn(Manifest.shape, k)).slice(0, 10).map(k => `The field ${JSON.stringify(shown(k, 60))} in plugin.json is not known and does nothing.`)

  const part = Object.hasOwn(m.extensions, KEY) ? parse(Part, m.extensions[KEY], ['extensions', KEY]) : undefined
  const has = (path: string) => files.some(f => f.path === path)
  for (const name of part?.page ? [part.page.script, ...part.page.styles] : []) if (!has(PAGE + name)) throw new PluginProblem(PAGE + name, 'plugin.json names this file, but it is not there.')
  if (part?.data.length && !part.page) throw new PluginProblem(MAIN, 'The field "data" is for a page, and there is no field "page".')
  if (!part?.page && files.some(f => f.path.startsWith(PAGE))) notes.push('There are files for a page, but plugin.json has no field "page", so there is none.')
  const { schedule } = part ?? {}
  const services = (part?.services ?? []).map(s => ({ ...s, key: s.key ?? null }))
  const mcp = readMcp(files)
  const declared = part?.tools ?? []
  const whyNot = !mcp ? undefined : 'why' in mcp ? mcp.why : declared.length === 0 ? 'plugin.json does not name them in the field "tools" of Corpo, so nobody could see them before the install.' : undefined
  const program = mcp && 'script' in mcp && whyNot === undefined ? { script: mcp.script } : null
  if (!mcp && declared.length) notes.push('plugin.json names tools, but there is no mcp.json with their program, so there are none.')
  return {
    skills: readSkills(files, notes),
    facts: {
      id: m.name, name: shown(m.displayName ?? '', 80) || m.name, version: shown(m.version, 60), about: shown(m.description, 500), publisher: part?.publisher ?? (shown(m.author?.name ?? '', 80) || null),
      page: part?.page ?? null, data: part?.data ?? [], needs: part?.needs ?? [], services, programs: part?.programs ?? [],
      tools: program ? declared : [], program,
      schedule: schedule ? { title: schedule.title, instructions: schedule.instructions, time: schedule.time, days: schedule.days, limits: { ms: schedule.minutes * 60_000, micros: Math.round(schedule.dollars * 1_000_000) } } : null,
      notRun: [
        ...(whyNot === undefined ? [] : [`It brings tools of its own (mcp.json). Corpo does not start them, so agents do not get them. ${whyNot}`]),
        ...(files.some(f => f.path === 'hooks.json' || f.path.startsWith('hooks.json/')) ? ['It brings commands that would start by themselves (hooks.json). Corpo never runs them.'] : []),
        ...(program ? notYet(services, part?.programs ?? []) : []),
      ],
      notes,
    },
  }
}

/** Everything that the owner has to allow. The ids are what the install compares, so a new wording of a reason asks for nothing new. */
export const asksOf = (f: PluginFacts): PluginAsk[] => [
  ...f.data.map((id): PluginAsk => ({ id, kind: 'data', text: PERMISSIONS[id].text })),
  ...f.tools.map((t): PluginAsk => ({ id: `tool ${t.name}`, kind: 'program', tool: t.name, text: `Give the tool ${t.name} to the agents that you choose: ${t.does}` })),
  ...f.services.flatMap((s): PluginAsk[] => [
    { id: `service ${s.address}`, kind: 'service', text: `Reach ${s.address}: ${s.reason.replace(/\.$/, '')}. This address can receive everything that the tool is given.` },
    ...(s.key === null ? [] : [{ id: `key ${s.address} ${s.key}`, kind: 'key' as const, text: `Use your key ${JSON.stringify(s.key)} for ${s.address}` }]),
  ]),
  ...f.programs.map((p): PluginAsk => ({ id: `program ${p.name} ${p.version}`, kind: 'program', text: `Run the program ${p.name}, version ${p.version}: ${p.reason}` })),
]
