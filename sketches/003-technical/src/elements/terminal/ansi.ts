/** The few ANSI codes that vitest and playwright print, as spans. In place of ansi-to-vue3. */
export interface Span { text: string, class: string }
const colours: Record<number, string> = { 31: 'text-bad', 32: 'text-ok', 33: 'text-ask', 36: 'text-muted-foreground', 90: 'text-muted-foreground' }
const grounds: Record<number, string> = { 41: 'bg-bad text-background', 42: 'bg-ok text-background', 46: 'bg-foreground/15' }

export function ansi(line: string): Span[] {
  let [bold, dim, colour, ground] = [false, false, '', '']
  const out: Span[] = []
  // eslint-disable-next-line no-control-regex
  line.split(/\u001B\[([\d;]*)m/).forEach((part, i) => {
    if (i % 2 === 0) {
      if (part)
        out.push({ text: part, class: [bold && 'font-semibold', ground || colour || (dim && 'text-muted-foreground')].filter(Boolean).join(' ') })
      return
    }
    for (const n of part.split(';').map(Number)) {
      if (n === 0)
        [bold, dim, colour, ground] = [false, false, '', '']
      else if (n === 1)
        bold = true
      else if (n === 2)
        dim = true
      else if (n === 22)
        [bold, dim] = [false, false]
      else if (n === 39)
        colour = ''
      else if (n === 49)
        ground = ''
      else if (grounds[n])
        ground = grounds[n]!
      else if (colours[n])
        colour = colours[n]!
    }
  })
  return out
}
// eslint-disable-next-line no-control-regex
export const plain = (text: string) => text.replace(/\u001B\[[\d;]*m/g, '')
