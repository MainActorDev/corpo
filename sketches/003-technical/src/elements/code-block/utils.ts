/** Small highlighter for the few snippets shown here, in place of shiki. Tones, not hues: colour is kept for state. */
export type Tone = 'plain' | 'key' | 'name' | 'text' | 'quiet'
export interface Token { text: string, tone: Tone }
export type Language = 'ts' | 'vue' | 'md' | 'json'

const words = 'import|from|export|async|await|function|return|const|let|if|else|new|interface|default|true|false|null|void|type'
const script = new RegExp(`(?<quiet>\\/\\/.*$|\\/\\*.*?\\*\\/)|(?<text>'(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"|\`[^\`]*\`)|(?<key>\\b(?:${words})\\b)|(?<name>[\\w$]+(?=\\())`, 'g')
const markup = new RegExp(`(?<quiet><!--.*?-->|\\/\\/.*$)|(?<text>'(?:[^'\\\\]|\\\\.)*'|"[^"]*")|(?<key><\\/?[\\w-]+|\\/?>|\\b(?:${words})\\b)|(?<name>[\\w$]+(?=\\())`, 'g')
const prose = /(?<key>^#+ .*$|^[\w-]+:(?= ))|(?<text>`[^`]*`)|(?<quiet>^---$|^\s*-(?= ))/g
const rules: Record<Language, RegExp> = { ts: script, json: script, vue: markup, md: prose }

export const languageOf = (path: string): Language => path.endsWith('.vue') || path.endsWith('.html') ? 'vue' : path.endsWith('.md') ? 'md' : path.endsWith('.json') ? 'json' : 'ts'

export function highlightLine(line: string, language: Language): Token[] {
  const out: Token[] = []
  let at = 0
  for (const m of line.matchAll(rules[language])) {
    if (m.index > at)
      out.push({ text: line.slice(at, m.index), tone: 'plain' })
    out.push({ text: m[0], tone: Object.entries(m.groups!).find(g => g[1] !== undefined)![0] as Tone })
    at = m.index + m[0].length
  }
  if (at < line.length)
    out.push({ text: line.slice(at), tone: 'plain' })
  return out
}

export interface Row { kind: 'same' | 'add' | 'del' | 'gap', n?: number, text: string }
export const splitLines = (code: string) => code.replace(/\n$/, '').split('\n')

/** A line diff (longest common subsequence) with three lines around each change. */
export function diffRows(before: string, after: string, around = 3): Row[] {
  const [a, b] = [splitLines(before), splitLines(after)]
  const len = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--)
      len[i]![j] = a[i] === b[j] ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!)
  }
  const all: Row[] = []
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      all.push({ kind: 'same', n: j + 1, text: b[j]! })
      i++
      j++
    }
    else if (i < a.length && (j >= b.length || len[i + 1]![j]! >= len[i]![j + 1]!)) {
      all.push({ kind: 'del', n: i + 1, text: a[i++]! })
    }
    else {
      all.push({ kind: 'add', n: j + 1, text: b[j++]! })
    }
  }
  const near = all.map((_, i) => all.slice(Math.max(0, i - around), i + around + 1).some(r => r.kind !== 'same'))
  return all.filter((_, i) => near[i])
}
