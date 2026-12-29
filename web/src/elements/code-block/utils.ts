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

export const splitLines = (code: string) => code.replace(/\n$/, '').split('\n')

