// A note in this browser that the page of a plugin is being opened or was asked whether it still works. A page that never ends a
// loop blocks the whole tab in Safari, and then nothing takes the note away. So a note that is still there tells the next visit.

const KEY = 'corpo.opening:'
/** Another tab that is open now has a note for a moment too. */
const FRESH_MS = 10_000

function tabId(): string {
  let id = sessionStorage.getItem('corpo.tab')
  if (!id) sessionStorage.setItem('corpo.tab', id = Math.random().toString(36).slice(2))
  return id
}
const nameOf = (plugin: string): string => `${KEY}${plugin}:${tabId()}`
/** A private window can refuse the storage. Then nothing is remembered. */
const quietly = <T>(work: () => T, otherwise: T): T => { try { return work() } catch { return otherwise } }

export const note = (plugin: string): void => quietly(() => localStorage.setItem(nameOf(plugin), String(Date.now())), undefined)
export const unnote = (plugin: string): void => quietly(() => localStorage.removeItem(nameOf(plugin)), undefined)

const notesOf = (plugin: string): string[] => Object.keys(localStorage).filter(k => k.startsWith(`${KEY}${plugin}:`))
/** True when the page stopped answering the last time, in this tab or in another one. */
export const hasStopped = (plugin: string): boolean => quietly(() => notesOf(plugin).some(k => k === nameOf(plugin) || Date.now() - Number(localStorage.getItem(k)) > FRESH_MS), false)
export const forgetNotes = (plugin: string): void => quietly(() => { for (const k of notesOf(plugin)) localStorage.removeItem(k) }, undefined)
