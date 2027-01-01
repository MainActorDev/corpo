// Talks to Corpo for the page of a plugin, so that no plugin writes the messages itself. Use it like this:
//
//   import { connect, call, open, onData } from './-/corpo.js'
//   const corpo = await connect()
//   const { briefs } = await call('list_briefs')
//
// Always call connect(), also in a page that asks for nothing: it answers the question of Corpo whether the page still works.
// The messages are a small part of the open standard MCP Apps (JSON-RPC 2.0), over a private line to the app around this page.

/**
 * @typedef {object} Corpo
 * @property {'light' | 'dark'} theme It is set on the page already. See onTheme.
 * @property {string} locale Such as "en-GB". Use it for dates and numbers, so that they read as in the rest of Corpo.
 * @property {string} timeZone Such as "Asia/Jakarta".
 * @property {string[]} tools What the owner allowed this plugin to call.
 */

/** Why Corpo did not do something. The message is plain English and may be shown. */
export class CorpoError extends Error {
  /** @param {string} message @param {string} code Such as "not_allowed", "too_many_calls" or "unreachable". */
  constructor(message, code) {
    super(message)
    this.name = 'CorpoError'
    this.code = code
  }
}

/** @type {MessagePort | undefined} */
let line
/** @type {Promise<Corpo> | undefined} */
let connected
let last = 0
/** @type {Map<number, { done: (result: any) => void, fail: (e: CorpoError) => void }>} */
const waiting = new Map()
/** @type {Set<(theme: 'light' | 'dark') => void>} */
const themes = new Set()
/** @type {Set<() => void>} */
const changes = new Set()

/** @param {object} message */
const send = message => line?.postMessage({ jsonrpc: '2.0', ...message })

/** @param {string} method @param {object} params @returns {Promise<any>} */
const ask = (method, params) => new Promise((done, fail) => {
  const id = ++last
  waiting.set(id, { done, fail })
  send({ id, method, params })
})

/** @param {'light' | 'dark'} theme */
const wear = theme => { document.documentElement.classList.toggle('dark', theme === 'dark') }

/** @param {MessageEvent} event */
function hear({ data }) {
  // Corpo asks now and then whether this page still works.
  if (data.method === 'ping') return send({ id: data.id, result: {} })
  if (data.method === 'ui/notifications/host-context-changed') {
    const { theme } = data.params
    if (!theme) return
    wear(theme)
    for (const then of themes) then(theme)
    return
  }
  if (data.method === 'corpo/data-changed') {
    for (const then of changes) then()
    return
  }
  const asked = waiting.get(data.id)
  if (!asked) return
  waiting.delete(data.id)
  if (data.error) asked.fail(new CorpoError(data.error.message, data.error.data?.code ?? 'refused'))
  else asked.done(data.result)
}

/** @returns {Promise<Corpo>} */
async function start() {
  // The first script of every page keeps the line until somebody asks for it.
  line = await globalThis.corpoPort
  line.onmessage = hear
  const { hostContext, corpo } = await ask('ui/initialize', { protocolVersion: '2026-01-26', appInfo: { name: document.title, version: '1' }, appCapabilities: {} })
  wear(hostContext.theme)
  send({ method: 'ui/notifications/initialized' })
  return { theme: hostContext.theme, locale: hostContext.locale, timeZone: hostContext.timeZone, tools: corpo.tools }
}

/** Connects this page with Corpo and puts on its theme. A second call gives the same answer. @returns {Promise<Corpo>} */
export function connect() { return connected ??= start() }

/**
 * Asks Corpo for data, or saves something. It fails with a CorpoError.
 * @param {string} tool Such as "list_briefs".
 * @param {object} [args]
 * @returns {Promise<any>}
 */
export async function call(tool, args = {}) {
  await connect()
  return (await ask('tools/call', { name: tool, arguments: args })).structuredContent
}

/**
 * Opens an address in a new tab, or a place in Corpo: "corpo:plugin", "corpo:thread/<id>", "corpo:schedule/<project>/<id>".
 * It works only right after a click or a key of the owner. Corpo asks him first when it did not give the address to this page itself.
 * An ordinary <a href> does the same by itself.
 * @param {string} address
 * @returns {Promise<void>}
 */
export async function open(address) {
  await connect()
  await ask('ui/open-link', { url: address })
}

/** Calls this when the owner changes the theme. The colours of the guide follow by themselves. @param {(theme: 'light' | 'dark') => void} then */
export function onTheme(then) { themes.add(then) }

/** Calls this when something that the page may read is different now. Ask for it again. @param {() => void} then */
export function onData(then) { changes.add(then) }

/** A new request id. A tool that saves something needs one. Send the same one again when you try the same thing again. @returns {string} */
export const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('')

// The frame can open nothing by itself, so a click on a link goes to Corpo. The third button of the mouse does not come as "click".
for (const kind of ['click', 'auxclick']) {
  document.addEventListener(kind, e => {
    const link = e.target instanceof Element ? e.target.closest('a[href]') : null
    const address = link?.getAttribute('href') ?? ''
    if (e.defaultPrevented || e.button === 2 || !/^(https?|corpo):/i.test(address)) return
    e.preventDefault()
    open(address).catch(() => {})
  })
}
// Escape leads back to the bar of Corpo. A page that uses Escape itself, such as to close a menu, calls preventDefault().
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) send({ method: 'corpo/escape' }) })
