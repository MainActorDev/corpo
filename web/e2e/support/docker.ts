// The stand-in for Docker of one test server. No test server ever finds the real one, see leash.ts: starting many containers uses up
// the memory of Docker Desktop, and then other containers on the same computer are killed.
import { renameSync } from 'node:fs'
import { join } from 'node:path'
import { fakeDocker } from '../../../server/test/support/tools.ts'

/** It is not on the computer until `arrive()` is called. `set` says what it does then, see fake-docker.ts. */
export function standIn() {
  const { dir, set, calls, count, running } = fakeDocker()
  const [here, away] = [join(dir, 'docker'), join(dir, 'docker-away')]
  renameSync(here, away)
  return { dir, command: here, set, calls, count, running, arrive: () => renameSync(away, here), leave: () => renameSync(here, away) }
}
export type StandIn = ReturnType<typeof standIn>
