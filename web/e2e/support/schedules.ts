// Schedules for a test: over the API, and the days that no test can wait for.
import type { Page } from '@playwright/test'
import type { NewScheduleAnswer, ScheduleFields, SchedulesAnswer } from '../../../server/src/api-types.ts'
import { send } from './company.ts'
import { inDatabase } from './hostile.ts'
import type { Site } from './site.ts'
import { agentId } from './skills.ts'
import { api } from './test.ts'

export const makeSchedule = async (page: Page, project: string, more: Partial<ScheduleFields> = {}): Promise<string> => (await send<NewScheduleAnswer>(page, `/api/projects/${project}/schedules`, {
  agentId: more.agentId ?? await agentId(page, 'Researcher'), title: 'Daily', instructions: 'Write a.md.', time: '06:00', days: [1, 2, 3, 4, 5, 6, 7], timeZone: 'Asia/Jakarta', limits: { ms: 600_000, micros: 500_000 }, ...more,
})).scheduleId
export const schedulesIn = async (page: Page, project: string) => (await api<SchedulesAnswer>(page, `/api/projects/${project}/schedules`)).schedules

const DAY = 24 * 60 * 60_000
/** Three days on which nothing started. The server itself pauses the schedule for them, in the check when it starts. */
export async function badDays(site: Site, id: string): Promise<void> {
  await site.stop()
  inDatabase(site.dir, db => {
    db.prepare('update schedule set on_since=? where id=?').run(Date.now() - 9 * DAY, id)
    for (const n of [3, 2, 1]) {
      const at = Date.now() - n * DAY
      db.prepare('insert into schedule_run(id,schedule_id,day,planned_at,at,skipped,reason) values(?,?,?,?,?,?,?)').run(`bad-${n}-${id}`, id, new Date(at).toISOString().slice(0, 10), at, at, 'not started', 'Researcher is paused.')
    }
  })
  await site.start()
}
/** A run that came so late, as if Corpo had been off at its time. */
export async function lateRun(site: Site, id: string, minutes: number): Promise<void> {
  await site.stop()
  inDatabase(site.dir, db => db.prepare(`update schedule_run set day='2026-12-28', planned_at=at-? where schedule_id=?`).run(minutes * 60_000, id))
  await site.start()
}
