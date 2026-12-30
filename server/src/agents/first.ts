// The agents that Corpo brings along. They are made once. After that they belong to the owner, and what he changed is never overwritten.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Store } from '../db/store.ts'
import { fieldsOf, makeAgent, mustAgent, saveAgent } from '../engine/agents.ts'
import { setAccess } from '../plugins/access.ts'
import { WEB_SEARCH } from '../plugins/web/plugin.ts'

const text = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8').trim()

/** `builtin` is the name in the database, so that a new name given by the owner does not matter. */
const FIRST = [
  { builtin: 'coordinator', name: 'Coordinator', file: './coordinator.md', maxOutputTokens: 8000, about: 'Reads the project chat and decides who works.' },
  { builtin: 'researcher', name: 'Researcher', file: './researcher.md', maxOutputTokens: 32_000, about: 'Finds facts on the web, compares options and writes them down with links.' },
  { builtin: 'product-manager', name: 'Product Manager', file: './product-manager.md', maxOutputTokens: 32_000, about: 'Turns findings and wishes into a short brief that somebody can work from.' },
  { builtin: 'designer', name: 'Designer', file: './designer.md', maxOutputTokens: 48_000, about: 'Draws two different page directions from a brief, and you pick one.' },
] as const

/** What Corpo wrote for an agent that it made itself. */
export function originalOf(builtin: string | null): { prompt: string; maxOutputTokens: number } | undefined {
  const first = FIRST.find(a => a.builtin === builtin)
  return first && { prompt: text(first.file), maxOutputTokens: first.maxOutputTokens }
}

/** A ready-made start for a new agent. */
export const copywriter = () => ({ name: 'Copywriter', about: 'Writes short, clear texts for pages, posts and messages.', prompt: text('./copywriter.md') })

/** Instructions of the coordinator that Corpo itself wrote before, as checksums. Only these are replaced by the new ones. */
const OLD_COORDINATOR: ReadonlySet<string> = new Set(['cbd430a3a3a0cd26a158d20245621708eeba7b357e35e6f501b68c2137bb3f74'])
const checksum = (s: string) => createHash('sha256').update(s).digest('hex')

export function makeFirstAgents(store: Store, model = ''): void {
  store.write(() => {
    for (const { file, ...a } of FIRST) {
      if (store.get('select 1 from agent where builtin=?', a.builtin)) continue
      // One with this name from an older version is taken as it is. It only gets what the coordinator needs to know.
      const old = store.get<{ id: string }>('select id from agent where name=? and builtin is null order by rowid limit 1', a.name)
      if (old) {
        store.run('update agent set builtin=? where id=?', a.builtin, old.id)
        const fields = fieldsOf(mustAgent(store, old.id))
        if (!fields.about) saveAgent(store, old.id, { ...fields, about: a.about })
      }
      const id = old?.id ?? makeAgent(store, { ...a, prompt: text(file), model })
      if (a.builtin === 'researcher') setAccess(store, WEB_SEARCH, id, true)
    }
    const { id } = store.get<{ id: string }>(`select id from agent where builtin='coordinator'`)!
    const fields = fieldsOf(mustAgent(store, id))
    if (OLD_COORDINATOR.has(checksum(fields.prompt.trim()))) saveAgent(store, id, { ...fields, prompt: text('./coordinator.md') })
  })
}
