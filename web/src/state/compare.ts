// Which lines differ between two texts. Both can be from a stranger and very large, so the search and what is shown have an end.

export interface Line {
  kind: 'same' | 'old' | 'new'
  /** Its number in the old text, and in the new one. */
  a: number | null
  b: number | null
  text: string
  /** Characters at its end that are not in `text`. */
  cut: number
}
export interface Comparison {
  /** A number stands for so many equal lines that are left out. */
  rows: (Line | number)[]
  gone: number
  come: number
  /** Lines that differ and are not in `rows`. */
  more: number
}
/** Lines from `a` to before `a2` of the old text, against `b` to before `b2` of the new one. */
interface Part { same: boolean, a: number, a2: number, b: number, b2: number }

const AROUND = 3
const MOST = { edits: 800, rows: 1500, line: 5000 } as const

/** The shortest way from one to the other, as Myers describes it. Undefined when it has more than `edits` steps. */
function pathOf(a: readonly string[], b: readonly string[]): Part[] | undefined {
  const [n, m] = [a.length, b.length]
  const reach = new Map([[1, 0]])
  const steps: Map<number, number>[] = []
  const comesDown = (k: number, d: number, at: Map<number, number>) => k === -d || k !== d && at.get(k - 1)! < at.get(k + 1)!
  for (let d = 0; d <= Math.min(n + m, MOST.edits); d++) {
    steps.push(new Map(reach))
    for (let k = -d; k <= d; k += 2) {
      let x = comesDown(k, d, reach) ? reach.get(k + 1)! : reach.get(k - 1)! + 1
      while (x < n && x - k < m && a[x] === b[x - k]) x++
      reach.set(k, x)
      if (x >= n && x - k >= m) return wayBack(d)
    }
  }
  return undefined

  function wayBack(d: number): Part[] {
    const parts: Part[] = []
    let [i, j] = [n, m]
    for (let e = d; i > 0 || j > 0; e--) {
      const at = i - j
      const down = comesDown(at, e, steps[e]!)
      const from = down ? at + 1 : at - 1
      const x = e === 0 ? 0 : steps[e]!.get(from)!
      const y = e === 0 ? 0 : x - from
      const [x1, y1] = e === 0 ? [0, 0] : down ? [x, y + 1] : [x + 1, y]
      if (i > x1) parts.push({ same: true, a: x1, a2: i, b: y1, b2: j })
      if (e > 0) parts.push({ same: false, a: x, a2: x1, b: y, b2: y1 })
      i = x
      j = y
    }
    return parts.reverse()
  }
}

export function compare(before: string, after: string): Comparison {
  const [a, b] = [before.split('\n'), after.split('\n')]
  let top = 0
  while (top < a.length && top < b.length && a[top] === b[top]) top++
  let end = 0
  while (end < a.length - top && end < b.length - top && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  const [aMid, bMid] = [a.slice(top, a.length - end), b.slice(top, b.length - end)]
  const middle = pathOf(aMid, bMid) ?? [{ same: false, a: 0, a2: aMid.length, b: 0, b2: bMid.length }]
  const parts: Part[] = []
  for (const p of [{ same: true, a: 0, a2: top, b: 0, b2: top }, ...middle.map(p => ({ same: p.same, a: p.a + top, a2: p.a2 + top, b: p.b + top, b2: p.b2 + top })), { same: true, a: a.length - end, a2: a.length, b: b.length - end, b2: b.length }]) {
    const last = parts.at(-1)
    if (last?.same === p.same) { last.a2 = p.a2; last.b2 = p.b2 }
    else if (p.a2 > p.a || p.b2 > p.b) parts.push(p)
  }

  const out: Comparison = { rows: [], gone: 0, come: 0, more: 0 }
  const row = (kind: Line['kind'], text: string, ai: number | null, bi: number | null) => out.rows.push({ kind, a: ai === null ? null : ai + 1, b: bi === null ? null : bi + 1, text: text.slice(0, MOST.line), cut: Math.max(0, text.length - MOST.line) })
  const differ = (kind: 'old' | 'new', from: number, to: number) => {
    const shown = Math.max(0, Math.min(to - from, MOST.rows - out.rows.length))
    for (let i = from; i < from + shown; i++) kind === 'old' ? row(kind, a[i]!, i, null) : row(kind, b[i]!, null, i)
    out.more += to - from - shown
  }
  for (const [nr, p] of parts.entries()) {
    if (!p.same) {
      out.gone += p.a2 - p.a
      out.come += p.b2 - p.b
      differ('old', p.a, p.a2)
      differ('new', p.b, p.b2)
      continue
    }
    if (out.more) continue
    const size = p.a2 - p.a
    const head = nr === 0 ? 0 : Math.min(AROUND, size)
    const tail = nr === parts.length - 1 ? 0 : Math.min(AROUND, size)
    const hidden = Math.max(0, size - head - tail)
    for (let i = 0; i < size; i++) {
      if (hidden && i === head) { out.rows.push(hidden); i += hidden - 1; continue }
      row('same', a[p.a + i]!, p.a + i, p.b + i)
    }
  }
  return out
}
