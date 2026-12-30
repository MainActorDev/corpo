// Reads a page of the Designer and says what would not work in it. This is a help for the agent: it can fix the page before
// anybody sees it. What keeps the owner safe is the address that pages are shown from, see address.ts.
// Every sign is read a fixed number of times, so the time grows only with the length of the page, whatever is in it.

const MAX_PROBLEMS = 12

const TAGS: Record<string, string> = {
  script: 'take out <script>: scripts never run here',
  noscript: 'take out <noscript> and put its content into the page',
  iframe: 'take out <iframe>: a page cannot hold another page', frame: 'take out <frame>', frameset: 'take out <frameset>',
  object: 'take out <object>', embed: 'take out <embed>', applet: 'take out <applet>', portal: 'take out <portal>',
  base: 'take out <base>',
  link: 'take out <link>: put the CSS into a <style> and use system fonts',
  form: 'take out <form>: nothing can be sent from this page. Fields and buttons may stand in a <div>',
  template: 'take out <template>', plaintext: 'take out <plaintext>', xmp: 'take out <xmp>', noembed: 'take out <noembed>', noframes: 'take out <noframes>',
}
/** Attributes that make the browser load something. */
const LOADS = new Set(['src', 'srcset', 'imagesrcset', 'poster', 'background', 'data', 'dynsrc', 'lowsrc', 'manifest', 'longdesc', 'classid', 'codebase', 'archive', 'profile'])
/** Attributes with words for a reader. */
const WORDS = new Set(['alt', 'title', 'content', 'placeholder', 'value', 'label', 'id', 'class'])

const NAMED: Record<string, string> = { colon: ':', sol: '/', lpar: '(', rpar: ')', quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', tab: '\t', newline: '\n', bsol: '\\', commat: '@', num: '#', nbsp: '\u00a0' }
const decode = (text: string): string => !text.includes('&') ? text : text.replace(/&(?:#x([0-9a-f]{1,8})|#(\d{1,8})|([a-z]{2,8}));?/gi, (all, hex?: string, dec?: string, name?: string) => {
  if (name) return NAMED[name.toLowerCase()] ?? all
  const code = hex ? parseInt(hex, 16) : Number(dec)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
})

const isSpace = (c: number): boolean => c === 32 || (c >= 9 && c <= 13 && c !== 11)

/** What a style loads from outside, or nothing. */
function styleProblem(css: string): string | undefined {
  if (!/[\\@(]/.test(css)) return undefined
  const text = css.replace(/\\(?:([0-9a-f]{1,6})[ \t\r\n\f]?|([^\r\n\f]))/gi, (_all, hex?: string, sign?: string) => {
    if (!hex) return sign ?? ''
    const code = parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  }).toLowerCase()
  if (text.includes('@import')) return '@import loads a style from outside'
  if (/image-set\(|cross-fade\(|(?<![\w-])(?:src|image)\(/.test(text)) return 'image-set(), image(), src() and cross-fade() are not allowed'
  for (let at = text.indexOf('url('); at >= 0; at = text.indexOf('url(', at + 4)) {
    let start = at + 4
    while (isSpace(text.charCodeAt(start)) || text[start] === '"' || text[start] === "'") start++
    if (text[start] !== '#' && !/^data:(?:image|font)\//.test(text.slice(start, start + 12))) return 'url() may only hold "#part" or "data:image/..."'
  }
  return undefined
}

function attributeProblem(tag: string, name: string, raw: string): string | undefined {
  const where = `<${tag} ${name}>`
  if (name.startsWith('on')) return `take out ${where}: scripts never run here`
  if (name === 'srcdoc') return `take out ${where}`
  if (name === 'action' || name === 'formaction' || name === 'ping') return `take out ${where}: nothing can be sent from this page`
  if (name === 'style') {
    const problem = styleProblem(decode(raw))
    return problem && `${where}: ${problem}`
  }
  if (WORDS.has(name) || name.startsWith('aria-') || name.startsWith('data-')) return undefined
  const value = decode(raw).trim().toLowerCase()
  if (name === 'attributename' && /href|src|^on/.test(value)) return `take out ${where}: an animation may not change an address`
  if (name === 'href' || name.endsWith(':href')) {
    if (value === '' || value.startsWith('#')) return undefined
    if (tag !== 'a' && tag !== 'area' && value.startsWith('data:image/')) return undefined
    return `${where}: a link may only lead to a part of this page, such as "#contact"`
  }
  if (LOADS.has(name)) return value.startsWith('data:image/') && !name.endsWith('srcset') ? undefined : `${where}: nothing may be loaded from outside. Draw it as inline SVG`
  if (value.includes('url(')) {
    const problem = styleProblem(value)
    return problem && `${where}: ${problem}`
  }
  return undefined
}

/** What the agent has to change, or an empty list. */
export function pageProblems(html: string): string[] {
  const found = new Set<string>()
  const note = (problem: string | undefined) => { if (problem) found.add(problem) }
  if (!/<(?:body|main|h1|section|div)[\s>]/i.test(html)) note('this is not a whole HTML page')
  const commentEnd = /--!?>/g
  const styleEnd = /<\/style/gi
  let at = 0
  while (found.size < MAX_PROBLEMS) {
    at = html.indexOf('<', at)
    if (at < 0) break
    if (html.startsWith('<!--', at)) {
      // A browser ends "<!-->" at once, so the search starts inside the opening.
      commentEnd.lastIndex = at + 2
      if (!commentEnd.test(html)) break
      at = commentEnd.lastIndex
      continue
    }
    let i = at + 1
    const isEnd = html[i] === '/'
    if (isEnd) i++
    if (!/[a-z]/i.test(html[i] ?? '')) { at++; continue }
    const start = i
    while (i < html.length && !isSpace(html.charCodeAt(i)) && html[i] !== '/' && html[i] !== '>') i++
    const tag = html.slice(start, Math.min(i, start + 40)).toLowerCase()
    if (!isEnd && Object.hasOwn(TAGS, tag)) note(TAGS[tag])

    let isRefresh = false
    // The attributes, up to the end of the tag.
    for (;;) {
      while (i < html.length && (isSpace(html.charCodeAt(i)) || html[i] === '/')) i++
      if (i >= html.length || html[i] === '>') break
      const nameStart = i++
      while (i < html.length && !isSpace(html.charCodeAt(i)) && html[i] !== '/' && html[i] !== '>' && html[i] !== '=') i++
      const name = html.slice(nameStart, Math.min(i, nameStart + 60)).toLowerCase()
      while (isSpace(html.charCodeAt(i))) i++
      let value = ''
      if (html[i] === '=') {
        i++
        while (isSpace(html.charCodeAt(i))) i++
        const quote = html[i]
        if (quote === '"' || quote === "'") {
          const end = html.indexOf(quote, i + 1)
          value = html.slice(i + 1, end < 0 ? html.length : end)
          i = end < 0 ? html.length : end + 1
        } else {
          const valueStart = i
          while (i < html.length && !isSpace(html.charCodeAt(i)) && html[i] !== '>') i++
          value = html.slice(valueStart, i)
        }
      }
      if (isEnd) continue
      if (tag === 'meta' && name === 'http-equiv' && decode(value).trim().toLowerCase() === 'refresh') isRefresh = true
      else note(attributeProblem(tag, name, value))
    }
    if (isRefresh) note('take out <meta http-equiv="refresh">: the page may not load itself again')
    at = i + 1
    if (tag === 'style' && !isEnd) {
      styleEnd.lastIndex = at
      const end = styleEnd.exec(html)?.index ?? html.length
      const problem = styleProblem(html.slice(at, end))
      note(problem && `<style>: ${problem}`)
      at = end
    }
  }
  return [...found]
}
