// Plugins for a test: folders on the shelf of its server, the install over the API, and briefs without an agent.
import { cpSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type FrameLocator, type Page } from '@playwright/test'
import type { BriefMark, CatalogueAnswer, InstallPluginAnswer, StoryMark } from '../../../server/src/api-types.ts'
import { approve, foldersIn, LIST } from '../../../server/src/plugins/catalogue.ts'
import { pluginFiles, writeFiles, yesTo, type Maker } from '../../../server/test/support/plugins.ts'
import { send } from './company.ts'
import { inDatabase } from './hostile.ts'
import type { Site } from './site.ts'
import { api } from './test.ts'

const REPO = fileURLToPath(new URL('../../../', import.meta.url))
export const MORNING = 'morning-brief'
export const PAGE = 'io.github.mainactordev.corpo/page/'

/** The folder that the program "shelf" offers. */
export function shelfOf(site: Site) {
  const dir = join(site.dir, 'shelf')
  const list = () => writeFileSync(join(dir, LIST), JSON.stringify({ plugins: foldersIn(dir).map(id => approve(dir, id)) }))
  return {
    at: (path: string) => join(dir, path),
    put(made: Maker = {}): string { const id = made.id ?? 'sample'; writeFiles(join(dir, id), pluginFiles(made)); list(); return id },
    /** A folder of this repository, as it is. */
    copy(from: string, id: string): string { rmSync(join(dir, id), { recursive: true, force: true }); cpSync(join(REPO, from), join(dir, id), { recursive: true }); list(); return id },
    /** The real plugin. */
    morning(): string { return this.copy(`plugins/${MORNING}`, MORNING) },
    approve: list,
  }
}

export const inCatalogue = async (page: Page, id: string) => (await api<CatalogueAnswer>(page, '/api/catalogue')).plugins.find(p => p.id === id)!
export const install = async (page: Page, id: string) => send<InstallPluginAnswer>(page, `/api/plugins/${id}/install`, yesTo(await inCatalogue(page, id)))
export const removePlugin = (page: Page, id: string) => send(page, `/api/plugins/${id}/remove`, { withSkills: false })

/** The page of a plugin inside of its frame. */
export const inside = (page: Page): FrameLocator => page.frameLocator('[data-plugin-frame] iframe')
export const frameState = (page: Page) => page.locator('[data-plugin-frame]')
export async function openPage(page: Page, id: string): Promise<FrameLocator> {
  await page.goto(`/plugins/${id}/page`)
  await expect(frameState(page)).toHaveAttribute('data-plugin-frame', 'shown')
  await fillsThePlace(page)
  return inside(page)
}
/** From the bar of Corpo down to the end of its place, over the whole width. */
export async function fillsThePlace(page: Page): Promise<void> {
  const left = await page.locator('[data-plugin-view]').evaluate(main => {
    const [m, bar, f] = [main, main.firstElementChild!, main.querySelector('iframe')!].map(e => e.getBoundingClientRect())
    return [f!.top - bar!.bottom, m!.bottom - f!.bottom, f!.left - m!.left, m!.right - f!.right].map(Math.round)
  })
  expect(left, 'room around the frame').toEqual([0, 0, 0, 0])
}

export interface BriefWords { title: string, intro: string, mark?: BriefMark | null, stories: { title: string, address: string, source: string, text: string, why: string, topic: string, mark?: StoryMark | null }[], failed?: { address: string, why: string }[] }
/** Puts briefs into the database, each with a finished task and its thread. `at`: when it came. The server must be stopped. */
export function putBriefs(site: Site, project: string, agent: string, briefs: readonly (BriefWords & { at: number })[]): void {
  inDatabase(site.dir, db => {
    for (const b of briefs) {
      const id = `b-${b.at}-${project.slice(0, 8)}`
      db.prepare('insert into thread(id,project_id,title,created_at) values(?,?,?,?)').run(`t-${id}`, project, b.title.slice(0, 100), b.at)
      db.prepare(`insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at) values(?,?,?,?,?,'Make it.','done',600000,1000000,500000,?,?)`).run(`k-${id}`, project, `t-${id}`, agent, b.title.slice(0, 100), b.at, b.at)
      db.prepare(`insert into run(id,task_id,state,queued_at,started_at,ended_at) values(?,?,'done',?,?,?)`).run(`r-${id}`, `k-${id}`, b.at, b.at, b.at)
      db.prepare('insert into file(id,project_id,path) values(?,?,?)').run(`f-${id}`, project, `briefs/${id}.md`)
      db.prepare(`insert into file_version(id,file_id,version,sha256,size,task_id,run_id,created_at) values(?,?,1,?,1,?,?,?)`).run(`v-${id}`, `f-${id}`, 'a'.repeat(64), `k-${id}`, `r-${id}`, b.at)
      db.prepare('insert into brief(id,task_id,file_version_id,day,title,intro,created_at,mark,marked_at) values(?,?,?,?,?,?,?,?,?)').run(id, `k-${id}`, `v-${id}`, new Date(b.at).toISOString().slice(0, 10), b.title, b.intro, b.at, b.mark ?? null, b.mark ? b.at : null)
      for (const [i, s] of b.stories.entries()) db.prepare('insert into brief_story(brief_id,nr,title,url,source,text,why,topic,mark,marked_at) values(?,?,?,?,?,?,?,?,?,?)').run(id, i + 1, s.title, s.address, s.source, s.text, s.why, s.topic, s.mark ?? null, s.mark ? b.at : null)
      for (const f of b.failed ?? []) db.prepare('insert into feed_read(task_id,url,name,problem,at) values(?,?,null,?,?)').run(`k-${id}`, f.address, f.why, b.at)
    }
  })
}
