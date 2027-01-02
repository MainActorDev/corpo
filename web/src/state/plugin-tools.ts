// Tools that plugins bring: their names in words, what one takes, and the texts of their programs. All of it was written by a stranger.
import { shallowRef, watch } from 'vue'
import type { PluginAsk, PluginExtras, PluginsAnswer } from '../../../server/src/api-types.ts'
import { useAnswer } from './live.ts'
import { session } from './session.ts'
import { listed } from './skills.ts'

/** Without characters that nobody can see or that turn the text around, and not longer than this. */
export function plain(text: string, most = Infinity): string {
  const clean = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
  return clean.length > most ? `${clean.slice(0, most).trimEnd()}...` : clean
}

// The names

interface Name { tool: string, plugin: string }
/** By the name that an agent uses. */
const names = shallowRef<ReadonlyMap<string, Name>>(new Map())
/** Keeps the names up to date, once for the whole app. */
export function useToolNames(): void {
  const answer = useAnswer<PluginsAnswer>(() => session.signedIn ? '/api/plugins' : null)
  watch(() => answer.data, (now) => { names.value = new Map(now?.plugins.flatMap(p => p.ownTools.map(t => [t.calledAs, { tool: t.name, plugin: p.name }] as const))) }, { immediate: true })
}
/** Null for a tool of Corpo itself. A plugin that was removed meanwhile is called by its id, which is a part of the name. */
export function toolOfPlugin(calledAs: string | null): Name | null {
  const known = calledAs && names.value.get(calledAs)
  if (known) return known
  const [, plugin, tool] = /^([a-z0-9-]+)(?:_[0-9a-f]{8})?__([a-zA-Z][\w-]*)$/.exec(calledAs ?? '') ?? []
  return plugin && tool ? { tool, plugin } : null
}
/** "title of the plugin Page title". A tool of Corpo itself keeps its name. */
export function toolWord(calledAs: string | null): string {
  const t = toolOfPlugin(calledAs)
  return t ? `${t.tool} of the plugin ${t.plugin}` : calledAs ?? ''
}

// What the owner allows

const reaches = (p: PluginExtras, a: PluginAsk): boolean => a.kind === 'service' && p.ownTools.length > 0 && p.services.some(s => a.id === `service ${s.address}` && s.key === null && new URL(s.address).port === '')
/** What an allowed thing does today, where its own text does not say it. */
export function effectOf(p: PluginExtras, a: PluginAsk): string {
  if (a.kind === 'data' || reaches(p, a)) return ''
  if (!p.ownTools.some(t => t.name === a.tool)) return 'Corpo cannot do this yet, so it has no effect today.'
  return p.asks.some(x => reaches(p, x)) ? 'It runs locked in a container, without your files and your keys. Of the internet it reaches only the addresses in this list.' : 'It runs locked in a container, without your files, your keys and the internet.'
}

// What a tool takes

type Form = Record<string, unknown>
const isForm = (x: unknown): x is Form => typeof x === 'object' && x !== null && !Array.isArray(x)
const TYPES: Record<string, string> = { string: 'text', integer: 'whole number', number: 'number', boolean: 'yes or no', null: 'nothing' }
function typeWord(x: unknown): string {
  if (!isForm(x)) return 'anything'
  if (Array.isArray(x.enum)) return `one of ${listed(x.enum.map(v => plain(String(v), 30)), 6)}`
  if ('const' in x) return `always ${plain(String(x.const), 30)}`
  const several = [x.anyOf, x.oneOf].find(Array.isArray)
  if (several) return [...new Set(several.map(typeWord))].join(' or ')
  return (Array.isArray(x.type) ? x.type : [x.type]).map((t) => {
    if (t === 'array') return x.items === undefined ? 'list' : `list, each one ${typeWord(x.items)}`
    if (t === 'object') return isForm(x.properties) && Object.keys(x.properties).length ? `group of ${listed(Object.keys(x.properties), 6)}` : 'group'
    return TYPES[String(t)] ?? 'anything'
  }).join(' or ')
}
export interface Field { name: string, type: string, isNeeded: boolean, about: string }
/** The fields of a form, in readable words. */
export function fieldsOf(takes: object): Field[] {
  const { properties, required } = takes as Form
  return Object.entries(isForm(properties) ? properties : {}).map(([name, x]) => ({
    name: plain(name, 64), type: plain(typeWord(x), 200), isNeeded: Array.isArray(required) && required.includes(name), about: isForm(x) && typeof x.description === 'string' ? plain(x.description, 300) : '',
  }))
}

// What came from outside

/** The result of a tool without the lines that Corpo writes around it for the agent. The end is missing when the text was cut. */
export function outsideText(text: string): string {
  const [, mark, inside] = /^\[outside text ([0-9a-f]{16}) begins: [^\n]*\]\n([\s\S]*)$/.exec(text) ?? []
  return inside === undefined ? text : inside.replace(new RegExp(`\\n\\[outside text ${mark} ends\\]$`), '')
}
