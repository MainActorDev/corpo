// The schedules of a project: making, changing, switching, trying and removing them.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { NewScheduleAnswer, RemovedAnswer, RunScheduleAnswer, ScheduleSavedAnswer, SwitchScheduleAnswer } from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { isTimeZone } from '../engine/limits.ts'
import { once } from '../engine/owner.ts'
import { addSchedule, changeSchedule, removeSchedule, runNow, switchSchedule } from '../engine/schedules.ts'
import { schedulesOf } from '../views/schedules.ts'
import { BOUNDS } from '../views/settings.ts'
import { id, line, requestId, whole } from './input.ts'

const Id = z.object({ id })
const fields = {
  agentId: id,
  title: line(120),
  instructions: z.string().trim().min(1, 'must not be empty').max(4000, 'must have at most 4000 characters'),
  time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'must be a time from 00:00 to 23:59'),
  days: z.array(whole(1, 7)).min(1, 'must have at least one day').max(7).transform(days => [...new Set(days)].sort()),
  timeZone: z.string().max(100).refine(isTimeZone, 'is not a known time zone, such as Asia/Jakarta'),
  limits: z.strictObject({ ms: whole(BOUNDS.taskMs.min, BOUNDS.taskMs.max), micros: whole(BOUNDS.taskMicros.min, BOUNDS.taskMicros.max) }),
}
const NewSchedule = z.object({ requestId, ...fields })
const ChangeSchedule = z.object({ requestId, basedOn: z.int().positive(), ...fields })
const Switch = z.object({ requestId, on: z.boolean() })
const Only = z.object({ requestId })

export function scheduleRoutes(app: FastifyInstance, engine: Engine): void {
  const { store } = engine
  app.get('/api/projects/:id/schedules', async req => schedulesOf(engine, Id.parse(req.params).id))

  app.post('/api/projects/:id/schedules', async (req): Promise<NewScheduleAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, ...f } = NewSchedule.parse(req.body)
    return once(store, requestId, req.person, ['new-schedule', id, JSON.stringify(f)], () => ({ scheduleId: addSchedule(store, id, f) }))
  })
  app.post('/api/schedules/:id', async (req): Promise<ScheduleSavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, basedOn, ...f } = ChangeSchedule.parse(req.body)
    return once(store, requestId, req.person, ['schedule', id, JSON.stringify([basedOn, f])], () => ({ version: changeSchedule(store, id, basedOn, f) }))
  })
  app.post('/api/schedules/:id/switch', async (req): Promise<SwitchScheduleAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, on } = Switch.parse(req.body)
    return once(store, requestId, req.person, ['switch-schedule', id, String(on)], () => {
      switchSchedule(store, id, on)
      return { on }
    })
  })
  app.post('/api/schedules/:id/run', async (req): Promise<RunScheduleAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, req.person, ['run-schedule', id], () => runNow(store, id))
  })
  app.post('/api/schedules/:id/remove', async (req): Promise<RemovedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, req.person, ['remove-schedule', id], () => {
      removeSchedule(store, id)
      return { removed: true as const }
    })
  })
}
