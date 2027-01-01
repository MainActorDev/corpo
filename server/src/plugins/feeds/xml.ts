// Reads RSS 2.0 and Atom. All of it comes from strangers, and while it is read the whole server waits.
import { DOMParser, type Element } from '@xmldom/xmldom'
import { cleanAddress } from '../web/addresses.ts'
import { PageError } from '../web/fetch.ts'
import { htmlToText, visible } from '../web/html.ts'

const ATOM = 'http://www.w3.org/2005/Atom'
const DUBLIN_CORE = 'http://purl.org/dc/elements/1.1/'
const CONTENT = 'http://purl.org/rss/1.0/modules/content/'
const MAX_TEXT = 400
const MAX_TITLE = 300
const MAX_NAME = 80
/** Of the HTML that a short text is made from. */
const MAX_HTML = 20_000
const DAY_MS = 24 * 60 * 60_000
/** Far more than a real feed of 2 MB has. With more, the parser needs about a second. */
const MAX_TAGS = 100_000
const MAX_DEPTH = 100

export interface Entry { title: string; url: string; at: number; text: string }
/** `entries` are newest first. */
export interface ReadFeed { name: string; entries: Entry[] }

const BROKEN = 'the feed is not valid XML'

/** One pass that never looks back, before the parser sees the text. It only counts, and the parser finds the other mistakes. */
function mustBeSmall(xml: string): void {
  const after = (mark: string, from: number): number => {
    const at = xml.indexOf(mark, from)
    if (at < 0) throw new PageError(BROKEN)
    return at + mark.length
  }
  /** The next one of these characters that is not inside quotes. */
  const next = (marks: string, from: number): number => {
    for (let at = from; at < xml.length;) {
      const c = xml[at]!
      if (marks.includes(c)) return at
      at = c === '"' || c === "'" ? after(c, at + 1) : at + 1
    }
    throw new PageError(BROKEN)
  }
  let [tags, depth] = [0, 0]
  for (let i = xml.indexOf('<'); i >= 0; i = xml.indexOf('<', i)) {
    if (xml.startsWith('<!--', i)) i = after('-->', i + 4)
    else if (xml.startsWith('<![CDATA[', i)) i = after(']]>', i + 9)
    else if (xml.startsWith('<?', i)) i = after('?>', i + 2)
    else if (xml.startsWith('</', i)) { depth--; i = after('>', i) }
    else if (xml.startsWith('<!', i)) {
      i = next('[>', i)
      if (xml[i] === '[') throw new PageError('the feed declares entities of its own, so it is not read')
    } else {
      i = next('>', i)
      if (xml[i - 1] !== '/') depth++
      if (++tags > MAX_TAGS || depth > MAX_DEPTH) throw new PageError('the feed has too many parts or levels')
    }
  }
}

function* childrenOf(el: Element): Generator<Element> {
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) yield n as Element
}
/** Children with the same namespace as their parent, so that media:title is no title. */
const all = (el: Element, name: string, space = el.namespaceURI ?? null): Element[] => [...childrenOf(el)].filter(c => c.localName === name && (c.namespaceURI ?? null) === space)
const first = (el: Element, name: string, space?: string): Element | undefined => all(el, name, space)[0]
const textIn = (el: Element | undefined): string => el?.textContent?.trim() ?? ''

/** Never cut inside a character. */
const cut = (text: string, max: number): string => text.length > max ? text.slice(0, max).replace(/[\ud800-\udbff]$/, '') : text
const oneLine = (text: string): string => visible(text).replace(/\s+/g, ' ').trim()

/** Atom says what a text is. In RSS a title is text that may hold entities, and everything else is HTML. */
function plain(el: Element | undefined, max: number): string {
  if (!el) return ''
  const raw = cut(textIn(el), MAX_HTML)
  const type = el.namespaceURI === ATOM ? el.getAttribute('type') ?? 'text' : el.localName === 'title' ? 'entities' : 'html'
  const text = type === 'html' || type === 'text/html' ? htmlToText(raw, 'https://feed.invalid/').text
    : type === 'entities' ? htmlToText(raw.replaceAll('<', '&lt;'), 'https://feed.invalid/').text : raw
  return cut(oneLine(text), max)
}

/** Some feeds give only a day, or no time zone. Both count as UTC and not as the time of this machine. */
function timeOf(text: string): number {
  const hasZone = /(?:[A-Z]{1,5}|[+-]\d\d:?\d\d)$/i.test(text)
  return [...(hasZone ? [] : [`${text} UTC`, `${text}Z`]), text].map(t => Date.parse(t)).find(at => !Number.isNaN(at)) ?? NaN
}

function addressOf(entry: Element, feed: string): string | undefined {
  const resolved = (link: string): string | undefined => {
    try { return link ? cleanAddress(new URL(link, feed).href) : undefined } catch { return undefined }
  }
  if (entry.namespaceURI === ATOM) {
    return all(entry, 'link').filter(l => ['alternate', null, ''].includes(l.getAttribute('rel'))).map(l => resolved(l.getAttribute('href')?.trim() ?? '')).find(Boolean)
  }
  const guid = first(entry, 'guid')
  // Without the mark it should be a link, but many put any word there. So it counts only as a whole address.
  return resolved(textIn(first(entry, 'link'))) ?? (guid && guid.getAttribute('isPermaLink')?.trim().toLowerCase() !== 'false' ? cleanAddress(textIn(guid)) : undefined)
}

export function readFeed(xml: string, address: string, now: number): ReadFeed {
  // Some feeds start with an empty line, which XML does not allow.
  const text = xml.trimStart()
  mustBeSmall(text)
  let root: Element | null
  try {
    root = new DOMParser({ locator: false, onError: level => { if (level !== 'warning') throw new Error(BROKEN) } }).parseFromString(text, 'text/xml').documentElement
  } catch { throw new PageError(BROKEN) }
  const channel = root?.localName === 'rss' ? first(root, 'channel') : root?.localName === 'feed' && root.namespaceURI === ATOM ? root : undefined
  if (!channel) throw new PageError('this is neither RSS 2.0 nor Atom')
  const entries = all(channel, channel === root ? 'entry' : 'item').flatMap((e): Entry[] => {
    const url = addressOf(e, address)
    const at = [first(e, 'pubDate'), first(e, 'date', DUBLIN_CORE), first(e, 'published'), first(e, 'updated')].map(d => timeOf(textIn(d))).find(t => !Number.isNaN(t))
    if (!url || at === undefined || at > now + DAY_MS) return []
    const short = plain(first(e, 'description') ?? first(e, 'encoded', CONTENT) ?? first(e, 'summary') ?? first(e, 'content'), MAX_TEXT)
    return [{ title: plain(first(e, 'title'), MAX_TITLE) || cut(short, 100) || url, url, at, text: short }]
  })
  return { name: plain(first(channel, 'title'), MAX_NAME) || new URL(address).hostname, entries: entries.sort((a, b) => b.at - a.at) }
}
