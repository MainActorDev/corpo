// Draws the Markdown that agents write: headings, lists, tables, code blocks, bold, italics and code.
// It builds elements and texts, never HTML from the file, so nothing in a file can run.
import { h, type FunctionalComponent, type VNodeChild } from 'vue'

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'rule' }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'list'; ordered: boolean; start: number; items: { text: string; inside: Block[] }[] }
  | { kind: 'text'; text: string }

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const FENCE = /^\s*(```|~~~)/
const HEADING = /^(#{1,6})\s+(.*?)\s*#*$/
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/
const DIVIDER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/

const cells = (line: string): string[] =>
  line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'))

export function parse(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const out: Block[] = []
  let i = 0
  const startsTable = (at: number) => lines[at]!.includes('|') && at + 1 < lines.length && lines[at + 1]!.includes('|') && DIVIDER.test(lines[at + 1]!)
  while (i < lines.length) {
    const line = lines[i]!
    const heading = HEADING.exec(line)
    if (!line.trim()) i++
    else if (FENCE.test(line)) {
      const mark = FENCE.exec(line)![1]!
      const from = ++i
      while (i < lines.length && !lines[i]!.trim().startsWith(mark)) i++
      out.push({ kind: 'code', text: lines.slice(from, i++).join('\n') })
    } else if (heading) {
      out.push({ kind: 'heading', level: heading[1]!.length, text: heading[2]! })
      i++
    } else if (RULE.test(line)) {
      out.push({ kind: 'rule' })
      i++
    } else if (startsTable(i)) {
      const head = cells(line)
      const rows: string[][] = []
      for (i += 2; i < lines.length && lines[i]!.includes('|') && lines[i]!.trim(); i++) {
        const row = cells(lines[i]!)
        rows.push(head.map((_, k) => row[k] ?? ''))
      }
      out.push({ kind: 'table', head, rows })
    } else if (ITEM.test(line)) {
      const [, indent, mark] = ITEM.exec(line)!
      const list: Extract<Block, { kind: 'list' }> = { kind: 'list', ordered: /\d/.test(mark!), start: Number.parseInt(mark!) || 1, items: [] }
      while (i < lines.length) {
        const item = ITEM.exec(lines[i]!)
        if (!item || item[1]!.length !== indent!.length || /\d/.test(item[2]!) !== list.ordered) break
        i++
        // What is indented deeper belongs to this item.
        const inside: string[] = []
        while (i < lines.length && lines[i]!.trim() && /^\s*/.exec(lines[i]!)![0].length > indent!.length) inside.push(lines[i++]!)
        const more = inside.findIndex(l => ITEM.test(l))
        const own = more < 0 ? inside : inside.slice(0, more)
        list.items.push({ text: [item[3]!, ...own.map(l => l.trim())].join(' '), inside: more < 0 ? [] : parse(inside.slice(more).join('\n')) })
        if (i + 1 < lines.length && !lines[i]!.trim() && ITEM.test(lines[i + 1]!)) i++
      }
      out.push(list)
    } else {
      const from = i++
      while (i < lines.length && lines[i]!.trim() && !HEADING.test(lines[i]!) && !FENCE.test(lines[i]!) && !ITEM.test(lines[i]!) && !startsTable(i)) i++
      out.push({ kind: 'text', text: lines.slice(from, i).join('\n') })
    }
  }
  return out
}

const INLINE = /`([^`]+)`|\*\*(?=\S)(.+?)(?<=\S)\*\*|\*(?=[^\s*])(.+?)(?<=\S)\*|(?<!\w)_(?=\S)(.+?)(?<=\S)_(?!\w)/s

export function inline(text: string): VNodeChild[] {
  const m = INLINE.exec(text)
  if (!m) return text ? [text] : []
  const [all, code, bold, star, line] = m
  const middle = code !== undefined ? h('code', { class: 'rounded-sm bg-foreground/10 px-1 py-0.5 font-mono text-[0.92em]' }, code)
    : bold !== undefined ? h('strong', { class: 'font-semibold text-foreground' }, inline(bold))
    : h('em', inline((star ?? line)!))
  return [...text.slice(0, m.index) ? [text.slice(0, m.index)] : [], middle, ...inline(text.slice(m.index + all.length))]
}

const headings = ['mt-7 text-balance font-semibold text-2xl leading-tight tracking-tight', 'mt-7 font-medium text-base', 'mt-5 font-medium text-sm']

function draw(b: Block): VNodeChild {
  switch (b.kind) {
    case 'heading': return h(`h${Math.min(6, b.level + 2)}`, { class: headings[Math.min(b.level, 3) - 1] }, inline(b.text))
    case 'code': return h('pre', { class: 'code mt-3 overflow-x-auto rounded-md border bg-inset px-3 py-2', tabindex: 0 }, b.text)
    case 'rule': return h('hr', { class: 'mt-6' })
    case 'text': return h('p', { class: 'mt-3 whitespace-pre-line text-muted-foreground text-sm leading-relaxed' }, inline(b.text))
    case 'list': return h(b.ordered ? 'ol' : 'ul', { class: ['mt-2 space-y-1 pl-5 text-muted-foreground text-sm leading-relaxed', b.ordered ? 'list-decimal' : 'list-disc'], start: b.ordered && b.start !== 1 ? b.start : undefined },
      b.items.map(x => h('li', [...inline(x.text), ...x.inside.map(draw)])))
    case 'table': return h('div', { class: 'mt-6 overflow-x-auto', tabindex: 0, role: 'region', 'aria-label': 'Table' }, h('table', { class: 'w-full text-left text-sm' }, [
      h('thead', { class: 'text-muted-foreground text-xs' }, h('tr', { class: 'border-b' }, b.head.map(c => h('th', { class: 'py-2 pr-4 align-bottom font-medium' }, inline(c))))),
      h('tbody', b.rows.map(r => h('tr', { class: 'border-b last:border-0' }, r.map((c, k) => h('td', { class: ['py-3 pr-4 align-top', k === 0 && 'font-medium'] }, inline(c)))))),
    ]))
  }
}

export const MarkdownText: FunctionalComponent<{ text: string }> = props => h('article', { class: '[overflow-wrap:anywhere] [&>*:first-child]:mt-0', 'data-markdown': '' }, parse(props.text).map(draw))
MarkdownText.props = ['text']
