import type { Store } from '../db/store.ts'
import { nextTurn } from './coordinator.ts'
import { arrive, queueIfReady } from './handoff.ts'
import { putBack } from './queue.ts'
import type { Runner } from './runner.ts'

const QUEUED_TOO_LONG_MS = 60_000
const QUESTION_TOO_LONG_MS = 24 * 60 * 60_000

/** The check that runs every minute, so that nothing stalls without a sign. Each find makes one event. */
export function sweep(store: Store, runner: Pick<Runner, 'running' | 'hasFreePlace' | 'isActive' | 'pump'>, bootId: string): void {
  const now = store.now()

  // A run that works in name only: its process is gone, or this process does not know it.
  const lost = store.all<{ id: string; task_id: string; boot_id: string }>(`select id, task_id, boot_id from run where state='working'`)
    .filter(r => r.boot_id !== bootId || !runner.isActive(r.id))
  // A task whose inputs are all done but that was never queued. One that waits for the page camera is not meant.
  const ready = store.all<{ id: string }>(
    `select id from task t where state='waiting' and not exists(
       select 1 from task_input i join task f on f.id=i.from_task_id where i.task_id=t.id and i.file_version_id is null and f.state<>'done')
     and not exists(select 1 from look where task_id=t.id and state='open')`)
  const old = store.all<{ id: string; task_id: string; run_id: string }>(
    `select id, task_id, run_id from question q where closed_at is null and created_at<=? and not exists(
       select 1 from event e where e.type='check.old_question' and e.run_id=q.run_id)`, now - QUESTION_TOO_LONG_MS)
  // A step has ended and no turn reads it. The two are saved together, so this is only a net.
  const unread = store.all<{ id: string }>(
    `select distinct r.project_id id from handoff s join work_request r on r.id=s.request_id where r.state='open' and s.kind='step' and s.turn_id is not null and s.ended_at is not null and s.read_by is null
     and exists(select 1 from agent where builtin='coordinator') and not exists(select 1 from task t where t.project_id=r.project_id and t.routing=1 and t.state not in ('done','stopped'))`)
  // With every place taken, waiting in the queue is normal.
  const stuck = runner.hasFreePlace ? store.all<{ id: string; task_id: string }>(
    `select id, task_id from run r where state='queued' and queued_at<=? and not exists(
       select 1 from event e where e.type='check.queued_run' and e.run_id=r.id and e.at>=r.queued_at)`, now - QUEUED_TOO_LONG_MS) : []

  if (lost.length + ready.length + unread.length + old.length + stuck.length > 0) {
    store.write(() => {
      for (const r of lost) {
        store.event('check.lost_run', { taskId: r.task_id, runId: r.id })
        putBack(store, r.id, 'lost')
      }
      for (const t of ready) {
        store.event('check.waiting_task', { taskId: t.id })
        for (const { id } of store.all<{ id: string }>('select from_task_id id from task_input where task_id=? and file_version_id is null and arrived_at is null', t.id)) arrive(store, t.id, id)
        queueIfReady(store, t.id)
      }
      for (const p of unread) {
        store.event('check.unread_step', { projectId: p.id })
        nextTurn(store, p.id)
      }
      for (const q of old) store.event('check.old_question', { taskId: q.task_id, runId: q.run_id }, { question: q.id })
      for (const r of stuck) store.event('check.queued_run', { taskId: r.task_id, runId: r.id })
    })
  }
  runner.pump()
}
