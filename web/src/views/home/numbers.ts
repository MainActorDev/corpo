import type { HomeAnswer, HomeWeek } from '../../../../server/src/api-types.ts'
import { costWord, dayName, many, money } from './words.ts'

/** The four key numbers. Each has one line that compares it. */
export interface KeyNumber { id: 'working' | 'finished' | 'spent' | 'problems', label: string, value: string, of: string, line: string, title?: string, strong?: boolean, to?: string, bars?: HomeWeek['days'] }
const week = (w: HomeWeek) => w.before === null ? 'No week before it yet' : `${w.before} in the week before`
export function numbersOf(d: HomeAnswer): KeyNumber[] {
  const title = 'Today and the six days before. The week before counts up to the same time of day.'
  const s = d.spent
  return [
    { id: 'working', label: 'Working now', value: String(d.working.now), of: `of ${d.working.atOnce} at once`, line: d.working.waiting ? `${many(d.working.waiting, 'task waits', 'tasks wait')} for a place` : 'No task waits for a place' },
    { id: 'finished', label: 'Finished in 7 days', value: String(d.finished.count), of: d.finished.count === 1 ? 'task' : 'tasks', line: week(d.finished), title, bars: d.finished.days },
    { id: 'spent', label: 'Spent today', value: costWord(s.today), of: s.today.measured === 'none' ? '' : `of ${money(s.limitMicros)}`, line: s.reached ? 'The limit is reached' : s.yesterdayByNow ? s.yesterdayByNow.measured === 'none' ? 'Your model has no price' : `${costWord(s.yesterdayByNow)} yesterday at this time` : 'Your first day', strong: s.reached, to: '/settings/models' },
    { id: 'problems', label: 'Problems', value: String(d.problems.total), of: 'in 7 days', line: `${many(d.stopped.count, 'task')} stopped${d.stopped.before === null ? '' : `, ${d.stopped.before} the week before`}`, title, bars: d.stopped.days },
  ]
}
export const barsWord = (days: HomeWeek['days']): string => days.map(x => `${dayName(x.day)} ${x.count}`).join(', ')
