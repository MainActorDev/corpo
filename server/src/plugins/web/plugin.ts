// Web search: find pages and read them. The first plugin, and it goes through the same door as later ones.
import * as z from 'zod'
import type { SearchServiceName } from '../../api-types.ts'
import type { Store } from '../../db/store.ts'
import { dayOf, getLimits } from '../../engine/limits.ts'
import { mustOwn, type Claim } from '../../engine/queue.ts'
import { tool, ToolRefusal } from '../../engine/tools.ts'
import { markUntrusted, wrapUntrusted } from '../../engine/untrusted.ts'
import { hasReadFeeds } from '../feeds/briefs.ts'
import type { Plugin, PluginManifest } from '../plugin.ts'
import { addressesIn, allowAddresses, cleanAddress, MAX_LINKS, mayOpen } from './addresses.ts'
import { fetchPage, PageError, type Page } from './fetch.ts'
import { htmlToText, visible } from './html.ts'
import { SearchError, type Search } from './search.ts'
import { chosenService } from './service.ts'

export const MAX_SEARCHES = 20
export const MAX_PAGES = 40
/** For a task that reads feeds. It has its list already, and the web is only for the background. */
export const WITH_FEEDS = { search: 5, read: 8 } as const
const MAX_RESULTS = 8
const MAX_RESULT_TEXT = 2000
const TEXT_BYTES = 20 * 1024
/** Pages kept in memory, so that reading on does not fetch the page again. */
const KEPT_PAGES = 20

export const WEB_SEARCH = 'web-search'

const NAMES: Record<SearchServiceName, string> = { searxng: 'your own SearXNG', tavily: 'Tavily' }

/** True for the service that is chosen now. */
const manifestFor = (service: SearchServiceName): PluginManifest => ({
  id: WEB_SEARCH, name: 'Web search', version: '1.1.0',
  about: `Finds pages on the public web and reads them as text. The search service is ${NAMES[service]}.`,
  tools: [
    { name: 'web_search', does: `Finds up to ${MAX_RESULTS} pages. At most ${MAX_SEARCHES} searches for a task${service === 'tavily' ? ', one credit each' : ''}.` },
    { name: 'web_read', does: `Reads one page as text. Only a page that a search found, that a page it read links to, or that you named. At most ${MAX_PAGES} pages for a task.` },
  ],
  access: [
    { kind: 'web', text: service === 'tavily' ? 'Sends the search words to api.tavily.com' : 'Sends the search words to your SearXNG, which asks a search engine such as Google' },
    { kind: 'web', text: 'Reads public pages over https, never a private address' },
    ...(service === 'tavily' ? [{ kind: 'key' as const, text: 'Uses the key "tavily". No agent sees it' }] : []),
  ],
  secret: service === 'tavily' ? 'tavily' : null,
})

/** The most that one search can cost. */
const CREDITS: Record<SearchServiceName, number> = { searxng: 0, tavily: 1 }

export interface WebParts { searches: Record<SearchServiceName, Search>; fetchPage?: (url: string, options: { signal?: AbortSignal | undefined }) => Promise<Page> }

interface Kept { title: string; url: string; text: Buffer; cut: boolean }

/** Counts the call against the task before anything goes out, so that a crash cannot hand out more. */
function begin(store: Store, claim: Claim, callId: string, kind: 'search' | 'read', url: string | null, credits = 0): number {
  return store.write(() => {
    mustOwn(store, claim)
    const { n } = store.get<{ n: number }>('select count(*) n from web_call where task_id=? and kind=?', claim.taskId, kind)!
    const most = hasReadFeeds(store, claim.taskId) ? WITH_FEEDS : { search: MAX_SEARCHES, read: MAX_PAGES }
    if (kind === 'search' && n >= most.search) throw new ToolRefusal(`this task has used its ${most.search} searches; work with what you have`)
    if (kind === 'read' && n >= most.read) throw new ToolRefusal(`this task has read its ${most.read} pages; work with what you have`)
    const day = dayOf(store.now(), getLimits(store).timeZone)
    const { id } = store.get<{ id: number }>(`insert into web_call(task_id,run_id,call_id,kind,day,credits,url,state,created_at) values(?,?,?,?,?,?,?,'open',?) returning id`,
      claim.taskId, claim.runId, callId, kind, day, credits, url, store.now())!
    store.event('web.started', { taskId: claim.taskId, runId: claim.runId }, { call: id, kind })
    return id
  })
}

function end(store: Store, claim: Claim, id: number, state: 'ok' | 'failed', change: { credits?: number | null; url?: string } = {}): void {
  store.run('update web_call set state=?, credits=coalesce(?,credits), final_url=?, closed_at=? where id=?', state, change.credits ?? null, change.url ?? null, store.now(), id)
  store.event('web.ended', { taskId: claim.taskId, runId: claim.runId }, { call: id, ok: state === 'ok' })
}

/** A part of the text that starts at a byte and is never cut inside a character. */
function part(text: Buffer, offset: number): { text: string; next: number | null } {
  const isInside = (i: number) => i < text.length && (text[i]! & 0xc0) === 0x80
  let from = offset
  while (isInside(from)) from++
  let to = Math.min(text.length, from + TEXT_BYTES)
  while (isInside(to)) to--
  return { text: text.subarray(from, to).toString('utf8'), next: to < text.length ? to : null }
}

export function webPlugin({ searches, fetchPage: open = fetchPage }: WebParts): Plugin {
  const kept = new Map<string, Kept>()

  return {
    id: WEB_SEARCH,
    manifest: store => manifestFor(chosenService(store)),
    tools({ store, claim, callId }) {
      const show = (page: Kept, offset: number): string => {
        if (offset >= page.text.length && offset > 0) throw new ToolRefusal(`the page ends before this offset; it has ${page.text.length} bytes`)
        const { text, next } = part(page.text, offset)
        const body = [page.title ? `Title: ${page.title}` : '', `Address: ${page.url}`, '', text || '(This page has no text. It may need a browser.)'].filter((l, i) => l || i === 2).join('\n')
        const more = next !== null ? `\nThere is more. Read on with offset ${next}.` : page.cut ? '\nThe page is longer, but the rest is too large to read.' : ''
        return wrapUntrusted(body, 'a page of the web') + more
      }

      return [
        tool('web_search', `Search the web. Gives up to ${MAX_RESULTS} pages with a short text of each. Open the pages you rely on with web_read.`,
          z.object({ query: z.string().trim().min(1).max(400).describe('Search words. Never put private text of the project in here') }), async ({ query }, signal) => {
            // Asked once for each search. When it fails, the other service is not tried: the owner chose who gets his words.
            const service = chosenService(store)
            const id = begin(store, claim, callId(), 'search', null, CREDITS[service])
            let answer
            try { answer = await searches[service](query, MAX_RESULTS, signal) } catch (e) {
              const known = e instanceof SearchError ? e : undefined
              store.write(() => end(store, claim, id, 'failed', { credits: known && !known.billed ? 0 : null }))
              if (known) throw new ToolRefusal(known.message)
              throw e
            }
            const results = answer.results.flatMap(r => {
              const url = cleanAddress(r.url)
              return url ? [{ url, title: visible(r.title).replace(/\s+/g, ' ').slice(0, 300), text: visible(r.text).slice(0, MAX_RESULT_TEXT) }] : []
            }).slice(0, MAX_RESULTS)
            store.write(() => {
              markUntrusted(store, claim)
              allowAddresses(store, claim.taskId, results.map(r => r.url))
              end(store, claim, id, 'ok', { credits: answer.credits })
            })
            if (results.length === 0) return 'Nothing was found. Use other words.'
            return wrapUntrusted(results.map((r, i) => `${i + 1}. ${r.title}\n${r.url}\n${r.text}`).join('\n\n'), 'results of a web search')
          }),

        tool('web_read', 'Read a page of the web as text. The address must come exactly from a search result, from a page you read, or from the owner.',
          z.object({ url: z.string().trim().min(1).max(2000), offset: z.int().min(0).default(0).describe('Where to read on, as the last answer said') }), async ({ url: input, offset }, signal) => {
            const url = cleanAddress(input)
            if (!url) throw new ToolRefusal('only complete addresses that start with https:// can be opened')
            if (!mayOpen(store, claim.taskId, url)) {
              throw new ToolRefusal('this address did not come from a search result, a page you read or the owner. Use an address exactly as it was given, or search for the page')
            }
            const name = `${claim.taskId} ${url}`
            const known = kept.get(name)
            if (known && offset > 0) return show(known, offset)

            const id = begin(store, claim, callId(), 'read', url)
            let page: Page
            try { page = await open(url, { signal }) } catch (e) {
              store.write(() => end(store, claim, id, 'failed'))
              if (e instanceof PageError) throw new ToolRefusal(e.message)
              throw e
            }
            const read = page.kind === 'html' ? htmlToText(page.body, page.url) : { title: '', text: visible(page.body), links: [] }
            store.write(() => {
              markUntrusted(store, claim)
              allowAddresses(store, claim.taskId, [page.url, ...[...read.links, ...addressesIn(read.text)].slice(0, MAX_LINKS)])
              end(store, claim, id, 'ok', { url: page.url })
            })
            const result: Kept = { title: read.title, url: page.url, text: Buffer.from(read.text, 'utf8'), cut: page.cut }
            kept.delete(name)
            kept.set(name, result)
            if (kept.size > KEPT_PAGES) kept.delete(kept.keys().next().value!)
            return show(result, offset)
          }),
      ]
    },
  }
}
