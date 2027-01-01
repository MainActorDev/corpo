// Which addresses a task may open: only those that came exactly from a search, from a page it read, or from the owner's own words.
// Otherwise a hostile page could make an agent send project text out inside an address.
import type { Store } from '../../db/store.ts'

const MAX_LENGTH = 2000
/** Of one page. The rest is not offered. */
export const MAX_LINKS = 2000

/** One spelling for the same address. What follows "#" never leaves the server, so it does not count. */
export function cleanAddress(input: string): string | undefined {
  if (input.length > MAX_LENGTH) return undefined
  try {
    const url = new URL(input)
    url.hash = ''
    return url.protocol === 'https:' ? url.href : undefined
  } catch { return undefined }
}

/** The web addresses in a text, without the punctuation around them. */
export function addressesIn(text: string): string[] {
  const found = new Set<string>()
  for (const [match] of text.matchAll(/https:\/\/[^\s<>"'`\\]{1,2000}/gi)) {
    let end = match.length
    while (end > 0 && '.,;:!?)]}*_'.includes(match[end - 1]!)) end--
    // With and without the closing marks: "(see https://a.example/b_(c))" can mean either.
    for (const part of [match.slice(0, end), match]) {
      const url = cleanAddress(part)
      if (url) found.add(url)
    }
    if (found.size >= MAX_LINKS) break
  }
  return [...found]
}

/** Only inside write(). */
export function allowAddresses(store: Store, taskId: string, urls: Iterable<string>): void {
  for (const input of urls) {
    const url = cleanAddress(input)
    if (url) store.run('insert into web_address(task_id,url) values(?,?) on conflict do nothing', taskId, url)
  }
}

/**
 * What the owner wrote himself: the goal, his messages, and his answers. An answer that he picked from the choices of an
 * agent is the agent's text, not his. Instructions written by the coordinator are not his either.
 */
export function ownersWords(store: Store, taskId: string): string[] {
  const { project_id: projectId, thread_id: threadId, instructions, opened_by: openedBy } = store.get<{ project_id: string; thread_id: string; instructions: string; opened_by: string | null }>(
    'select project_id, thread_id, instructions, opened_by from task where id=?', taskId)!
  const { goal, chat } = store.get<{ goal: string; chat: string }>('select goal, chat_thread_id chat from project where id=?', projectId)!
  return [
    goal, ...(openedBy ? [] : [instructions]),
    ...store.all<{ text: string }>(`select text from post where author='owner' and thread_id in (?,?)`, chat, threadId).map(p => p.text),
    ...store.all<{ answer: string; choices: string }>(`select answer, choices from question where task_id=? and kind='agent' and answer is not null`, taskId)
      .filter(q => !(JSON.parse(q.choices) as { id: string }[]).some(c => c.id === q.answer)).map(q => q.answer),
  ]
}

export const mayOpen = (store: Store, taskId: string, url: string): boolean =>
  store.get('select 1 from web_address where task_id=? and url=?', taskId, url) !== undefined || ownersWords(store, taskId).some(text => addressesIn(text).includes(url))
