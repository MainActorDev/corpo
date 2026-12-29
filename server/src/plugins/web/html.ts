// Turns HTML into plain text with headings, lists and links. One pass from start to end that never looks back, so broken or
// hostile HTML takes time in proportion to its size. It is not a browser: it only has to be readable, and to hide what a reader would not see.

export interface PageText { title: string; text: string; /** The addresses of the links that a reader can see. */ links: string[] }

/** Their content is not for reading. */
const SKIP = new Set(['script', 'style', 'template', 'noscript', 'svg', 'math', 'iframe', 'object', 'canvas', 'select', 'datalist', 'video', 'audio', 'textarea', 'dialog'])
/** Everything up to the end tag is text, also what looks like a tag. */
const RAW = new Set(['script', 'style', 'textarea', 'title', 'iframe', 'noscript', 'xmp', 'noembed', 'noframes'])
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'details', 'div', 'dl', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'ul'])
/** A new one ends the one before, when its end tag is missing. */
const SIBLINGS: Record<string, string> = { li: 'item', dt: 'def', dd: 'def', tr: 'row', td: 'cell', th: 'cell', option: 'option' }
const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', yen: '¥', cent: '¢', mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', bull: '•', middot: '·', times: '×', deg: '°', plusmn: '±', frac12: '½', rarr: '→', larr: '←', ensp: ' ', emsp: ' ', thinsp: ' ', shy: '',
}
const MAX_LINK = 2000

function decode(text: string): string {
  if (!text.includes('&')) return text
  return text.replace(/&(?:#x([0-9a-f]{1,6})|#([0-9]{1,7})|([a-z][a-z0-9]{1,10}));?/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? all
    const code = hex ? parseInt(hex, 16) : Number(dec)
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : ''
  })
}

/** Characters that no reader sees but a model does: control and direction marks, and the invisible "tag" letters. */
export const visible = (text: string): string =>
  text.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff\u{e0000}-\u{e007f}]/gu, '')

const isSpace = (c: number) => c === 32 || (c >= 9 && c <= 13)
const isLetter = (c: number) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122)

interface Tag { name: string; closing: boolean; attributes: Map<string, string>; end: number }

/** Reads the tag that starts at `at`. Undefined when "<" is just a character. */
function readTag(html: string, at: number): Tag | undefined {
  const closing = html.charCodeAt(at + 1) === 47
  let i = at + (closing ? 2 : 1)
  if (!isLetter(html.charCodeAt(i))) return undefined
  const from = i
  const n = html.length
  const isEnd = (c: number) => isSpace(c) || c === 47 || c === 62
  while (i < n && !isEnd(html.charCodeAt(i))) i++
  const name = html.slice(from, Math.min(i, from + 40)).toLowerCase()
  const attributes = new Map<string, string>()
  while (i < n && html.charCodeAt(i) !== 62) {
    const c = html.charCodeAt(i)
    if (isSpace(c) || c === 47) { i++; continue }
    const start = i++
    while (i < n && !isEnd(html.charCodeAt(i)) && html.charCodeAt(i) !== 61) i++
    const key = html.slice(start, Math.min(i, start + 40)).toLowerCase()
    while (i < n && isSpace(html.charCodeAt(i))) i++
    let value = ''
    if (html.charCodeAt(i) === 61) {
      i++
      while (i < n && isSpace(html.charCodeAt(i))) i++
      const quote = html[i]
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, i + 1)
        const to = close < 0 ? n : close
        value = html.slice(i + 1, Math.min(to, i + 1 + MAX_LINK * 2))
        i = to + 1
      } else {
        const v = i
        while (i < n && !isSpace(html.charCodeAt(i)) && html.charCodeAt(i) !== 62) i++
        value = html.slice(v, Math.min(i, v + MAX_LINK * 2))
      }
    }
    if (attributes.size < 50 && !attributes.has(key)) attributes.set(key, value)
  }
  return { name, closing, attributes, end: Math.min(i + 1, n) }
}

function isHidden({ name, attributes: a }: Tag): boolean {
  // Some pages hide themselves until their script runs.
  if (name === 'html' || name === 'body') return false
  if (SKIP.has(name) || a.has('hidden') || a.get('aria-hidden')?.trim().toLowerCase() === 'true') return true
  const style = a.get('style')
  return style !== undefined && /(?:^|;)(?:display:none|visibility:(?:hidden|collapse)|opacity:0(?:\.0*)?(?![.\d])|font-size:0(?![.\d]))/i.test(style.replace(/\s+/g, ''))
}

export function htmlToText(html: string, address: string): PageText {
  const out: string[] = []
  const links = new Set<string>()
  const open: { name: string; hidden: boolean }[] = []
  /** How many of each are open, so that an end tag without a start costs nothing. */
  const count = new Map<string, number>()
  let hidden = 0
  let pre = 0
  let lines = 2
  let space = false
  let title = ''
  let base = address
  let link: { url: string; at: number } | undefined

  const put = (text: string) => { out.push(text); lines = 0; space = false }
  /** At least this many line ends before the next text. */
  const gap = (wanted: number) => {
    for (; lines < wanted; lines++) out.push('\n')
    space = false
  }
  const text = (raw: string) => {
    if (hidden || !raw) return
    const t = visible(decode(raw))
    if (pre) {
      if (t) put(t)
      return
    }
    const words = t.split(/\s+/).filter(Boolean)
    if (/^\s/.test(t)) space = true
    if (words.length === 0) return
    const joined = words.join(' ')
    const before = space && lines === 0 ? ' ' : ''
    put(before + joined)
    space = /\s$/.test(t)
  }
  const endLink = () => {
    if (!link) return
    const { url, at } = link
    link = undefined
    // A link without any text cannot be seen.
    if (!out.slice(at).some(t => t.trim())) {
      out.length = at - 1
      space = true
      return
    }
    links.add(url)
    put(`](${url})`)
  }
  const pop = () => {
    const e = open.pop()!
    count.set(e.name, count.get(e.name)! - 1)
    if (e.hidden) hidden--
    if (e.name === 'pre') pre--
    if (e.name === 'a') endLink()
  }
  const close = (name: string) => {
    if (!count.get(name)) return
    while (open.at(-1)!.name !== name) pop()
    pop()
    if (hidden) return
    if (BLOCK.has(name)) gap(2)
    else if (name === 'li' || name === 'tr' || name === 'dd' || name === 'dt') gap(1)
    else if ((name === 'td' || name === 'th') && lines === 0) put(' |')
  }

  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt < 0) { text(html.slice(i)); break }
    if (lt > i) text(html.slice(i, lt))
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end < 0 ? html.length : end + 3
      continue
    }
    const second = html[lt + 1]
    if (second === '!' || second === '?') {
      const end = html.indexOf('>', lt)
      i = end < 0 ? html.length : end + 1
      continue
    }
    const tag = readTag(html, lt)
    if (!tag) { text('<'); i = lt + 1; continue }
    i = tag.end
    const { name } = tag
    if (tag.closing) { close(name); continue }

    if (RAW.has(name)) {
      const ending = new RegExp(`</${name}(?=[\\s/>])`, 'gi')
      ending.lastIndex = i
      const found = ending.exec(html)
      if (name === 'title' && !title) title = visible(decode(html.slice(i, Math.min(found?.index ?? html.length, i + 1000)))).replace(/\s+/g, ' ').trim().slice(0, 300)
      i = found ? readTag(html, found.index)!.end : html.length
      continue
    }
    if (name === 'base' && base === address) {
      try { base = new URL(decode(tag.attributes.get('href') ?? ''), address).href } catch { /* the address of the page stays */ }
    }
    if (BLOCK.has(name) && open.at(-1)?.name === 'p') pop()
    if (SIBLINGS[name] && SIBLINGS[open.at(-1)?.name ?? ''] === SIBLINGS[name]) close(open.at(-1)!.name)
    if (name === 'a' && count.get('a')) close('a')

    if (!hidden && !isHidden(tag)) {
      if (name === 'br') { if (pre) put('\n'); else gap(Math.min(lines + 1, 2)) }
      else if (BLOCK.has(name)) gap(2)
      else if (name === 'li') gap(1)
      else if (name === 'tr' || name === 'dt' || name === 'dd') gap(1)
      if (/^h[1-6]$/.test(name)) { put(`${'#'.repeat(Number(name[1]))} `) }
      else if (name === 'li') put('- ')
      else if ((name === 'td' || name === 'th') && lines === 0) space = true
    }
    if (VOID.has(name)) continue
    const hide = isHidden(tag)
    open.push({ name, hidden: hide })
    count.set(name, (count.get(name) ?? 0) + 1)
    if (hide) hidden++
    if (name === 'pre') pre++
    if (name === 'a' && !hidden) {
      const href = decode(tag.attributes.get('href') ?? '').trim()
      let url: string | undefined
      try { url = href && !href.startsWith('#') && href.length <= MAX_LINK ? new URL(href, base).href : undefined } catch { /* not an address */ }
      if (url && /^https?:/.test(url)) {
        if (space && lines === 0) out.push(' ')
        space = false
        out.push('[')
        link = { url, at: out.length }
      }
    }
  }
  while (open.length) pop()
  // Not with a pattern such as / +\n/: on a long run of spaces that takes hours, and the whole server waits.
  return { title, text: out.join('').split('\n').map(line => line.trimEnd()).join('\n').trim(), links: [...links] }
}
