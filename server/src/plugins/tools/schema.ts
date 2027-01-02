// The form of what a tool takes. It comes from the program of a stranger and goes to the model with every call, and a provider turns
// down the whole request when one form is wrong. So only what is known here goes on, and a wrong form takes only its own tool away.

export const MAX_SCHEMA = 16 * 1024
const DEEPEST = 12
type Json = Record<string, unknown>

/** Why a form cannot be used, in words for the owner. */
export class SchemaProblem extends Error {}
const no = (why: string): never => { throw new SchemaProblem(why) }

const TYPES = new Set(['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'])
const isObject = (x: unknown): x is Json => typeof x === 'object' && x !== null && !Array.isArray(x)
/** Without characters that nobody can see. */
const plain = (text: string): string => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu, '')

const string = (x: unknown) => typeof x === 'string' ? plain(x) : no('a text in it is not a text')
const count = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0 ? x : no('a length in it is not a whole number')
const number = (x: unknown) => typeof x === 'number' && Number.isFinite(x) ? x : no('a limit in it is not a number')
const boolean = (x: unknown) => typeof x === 'boolean' ? x : no('a switch in it is not true or false')
const value = (x: unknown) => x === null || typeof x === 'number' || typeof x === 'boolean' ? x : string(x)
const many = (one: (x: unknown, deep: number) => unknown, least = 0) => (x: unknown, deep: number) => Array.isArray(x) && x.length >= least ? x.map(y => one(y, deep)) : no('a list in it is not a list')
const named = (x: unknown, deep: number) => {
  if (!isObject(x)) return no('"properties" must be an object')
  return Object.fromEntries(Object.entries(x).map(([name, form]) => /^[a-zA-Z0-9_.-]{1,64}$/.test(name) && name !== '__proto__' ? [name, schema(form, deep)] : no('a field in it has a name that models do not take')))
}
const pattern = (x: unknown) => {
  try { new RegExp(string(x) as string, 'u') } catch { no('a pattern in it cannot be read') }
  return x
}

const KNOWN: Readonly<Record<string, (x: unknown, deep: number) => unknown>> = {
  type: x => (Array.isArray(x) && x.length ? x : [x]).every(t => TYPES.has(t as string)) ? x : no('a type in it is not known'),
  title: string, description: string, format: string, pattern, default: value, const: value, enum: many(value, 1),
  minimum: number, maximum: number, exclusiveMinimum: number, exclusiveMaximum: number, multipleOf: number,
  minLength: count, maxLength: count, minItems: count, maxItems: count, uniqueItems: boolean,
  required: many(string), properties: named, items: schema, anyOf: many(schema, 1), oneOf: many(schema, 1), allOf: many(schema, 1),
  additionalProperties: (x, deep) => typeof x === 'boolean' ? x : schema(x, deep),
}

function schema(x: unknown, deep: number): unknown {
  if (x === true) return {}
  if (!isObject(x)) return no('a part of it is not an object')
  if (deep > DEEPEST) return no('it is too deep')
  // A model would get a form that leads to nothing.
  if ('$ref' in x) return no('it refers to another part of itself ("$ref")')
  return Object.fromEntries(Object.entries(x).flatMap(([key, v]) => Object.hasOwn(KNOWN, key) ? [[key, leaveOutOdd(key, v, deep)] as const] : []).filter(([, v]) => v !== undefined))
}
/** A default can be a whole object. It helps nobody enough to lose the tool. */
const leaveOutOdd = (key: string, v: unknown, deep: number): unknown => key === 'default' && typeof v === 'object' && v !== null ? undefined : KNOWN[key]!(v, deep + 1)

/** Says in place of a form why there is none. A form that was read never has it, because it is not a known word. */
export const WHY_NOT = 'x-corpo-why'
/** The form that goes to the model. Throws a SchemaProblem. */
export function usableSchema(input: unknown): Json {
  if (!isObject(input) || input.type !== 'object') return no('it must describe an object')
  if (Buffer.byteLength(JSON.stringify(input)) > MAX_SCHEMA) return no(`it is larger than ${MAX_SCHEMA / 1024} KB`)
  if (['anyOf', 'oneOf', 'allOf'].some(k => k in input)) return no('it offers several forms at the top')
  const { properties = {}, ...rest } = schema(input, 0) as Json
  const names = rest.required as string[] | undefined
  if (names?.some(n => !Object.hasOwn(properties as Json, n))) return no('it requires a field that it does not describe')
  return { ...rest, properties }
}
