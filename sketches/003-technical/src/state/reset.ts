import { agents, company, docs, projects, team } from './data'
import { events, plugins, seconds } from './log'
import { toolsOf } from './profile'
import { clocks, run } from './run'
import { settings } from './settings'
import { feeds, files, finished, notices, threads, ui } from './store'

const all: object[] = [agents, team, docs, projects, events, plugins, settings, feeds, files, finished, notices, threads, run, clocks, toolsOf, ui]
const copies = all.map(o => JSON.stringify(o))

/** Puts all sample data back to the start. */
export function resetState() {
  all.forEach((target, i) => {
    const old = JSON.parse(copies[i]!)
    if (Array.isArray(target)) {
      target.splice(0, target.length, ...old)
      return
    }
    for (const k of Object.keys(target)) {
      if (!(k in old))
        delete (target as Record<string, unknown>)[k]
    }
    Object.assign(target, old)
  })
  company.value = 'Steward Labs'
  seconds.value = 0
}
