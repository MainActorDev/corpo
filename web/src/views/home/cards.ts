// Which cards there are, how high they will be, and where they stand.
import type { HomeAnswer, HomeCost, Measured } from '../../../../server/src/api-types.ts'

export type CardId = 'needs' | 'live' | 'spending' | 'agents' | 'recent' | 'projects' | 'coming' | 'problems'
/** The last 14 days together. */
export function fortnight(d: HomeAnswer): HomeCost {
  const kinds = new Set<Measured>(d.spent.days.filter(x => x.micros || x.measured !== 'all').map(x => x.measured))
  return { micros: d.spent.days.reduce((n, x) => n + x.micros, 0), heldMicros: d.spent.today.heldMicros, measured: kinds.size > 1 ? 'some' : [...kinds][0] ?? 'all' }
}
const table = (rows: number) => 69 + rows * 52
/** About how high a card is at 600 px. It only decides the column, so a few pixels do not matter. */
function heightOf(id: CardId, d: HomeAnswer, most: number): number {
  const shown = d.questions.slice(0, most)
  return {
    needs: 41 + shown.reduce((n, q) => n + (q.decision ? 205 : 122), 0) + Math.min(most - shown.length, d.paused.length) * 66, live: table(d.live.list.length), spending: d.since !== null && d.since >= d.day.start ? 90 : 270, agents: table(d.agents.list.length),
    recent: table(d.recent.list.length), projects: table(d.projects.list.length), coming: 41 + d.coming.list.length * 52, problems: 41 + d.problems.list.length * 52,
  }[id]
}
/** A card that has nothing to show is not there. The line of Quiet.vue says it. */
export const hasCard = (id: CardId, d: HomeAnswer): boolean => id === 'needs' ? d.questions.length + d.paused.length > 0 : id === 'spending' ? true : d[id].total > 0
/** Two columns of about the same height. Each card, in the order of its weight, goes where there is more room. */
export function columns(ids: readonly CardId[], d: HomeAnswer, most: number): [CardId[], CardId[]] {
  const out: [CardId[], CardId[]] = [[], []]
  const high = [0, 0]
  for (const id of ids.filter(x => hasCard(x, d))) {
    const to = high[1]! < high[0]! ? 1 : 0
    out[to]!.push(id)
    high[to]! += heightOf(id, d, most) + 12
  }
  return out
}
export const IDLE = 'Nobody is working'
export function quietWords(d: HomeAnswer): string[] {
  return [...!hasCard('needs', d) ? ['Nothing needs you'] : [], ...!hasCard('live', d) ? [IDLE] : [], ...!hasCard('problems', d) ? ['No problems in the last 7 days'] : []]
}
