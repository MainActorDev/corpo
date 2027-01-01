// What is kept of feeds and briefs: the sources of a task, the entries it was shown, the brief, and the marks of the owner.
import type { BriefInfo, BriefMark, BriefStory, PluginBriefsData, StoryMark } from '../../api-types.ts'
import { newId, type Store } from '../../db/store.ts'
import { OwnerError } from '../../engine/errors.ts'
import { once } from '../../engine/owner.ts'
import type { Claim } from '../../engine/queue.ts'
import { skillsOfTask } from '../../engine/skills.ts'
import { addressesIn, ownersWords } from '../web/addresses.ts'
import type { Entry, ReadFeed } from './xml.ts'

const DAY_MS = 24 * 60 * 60_000
const MAX_ENTRIES = 60
const MAX_OF_SOURCE = 10
const MAX_MARKS = 30
const MAX_BRIEFS = 30

/**
 * The feeds that a task may read: those in the owner's own words, and those in the settings of its skills. Never what a page,
 * an agent or the text of a skill names. A skill that only could be opened does not count.
 */
export function feedsAllowed(store: Store, taskId: string): Set<string> {
  const settings = skillsOfTask(store, taskId).filter(s => s.use === 'always' || s.opened_at !== null).flatMap(s => Object.values(JSON.parse(s.final) as Record<string, string>))
  return new Set([...ownersWords(store, taskId), ...settings].flatMap(addressesIn))
}

// The sources of a task.

export type Source = { url: string } & ({ feed: ReadFeed } | { problem: string })

/** Only inside write(). The last result of each source counts. */
export function keepSources(store: Store, taskId: string, sources: readonly Source[]): void {
  for (const s of sources) {
    store.run('insert into feed_read(task_id,url,name,problem,at) values(?,?,?,?,?) on conflict do update set name=excluded.name, problem=excluded.problem, at=excluded.at',
      taskId, s.url, 'feed' in s ? s.feed.name : null, 'feed' in s ? null : s.problem, store.now())
  }
}
export const hasReadFeeds = (store: Store, taskId: string): boolean => store.get('select 1 from feed_read where task_id=?', taskId) !== undefined
export const hasGoodFeed = (store: Store, taskId: string): boolean => store.get('select 1 from feed_read where task_id=? and problem is null', taskId) !== undefined
export const failedSources = (store: Store, taskId: string): BriefInfo['failed'] =>
  store.all<{ address: string; why: string }>('select url address, problem why from feed_read where task_id=? and problem is not null order by rowid', taskId)

// The choice of entries.

/** A title that is only the number of a test version, such as 0.181.0-alpha.34. "iOS 27.4 beta 1" is news and stays. */
const isTestVersion = (title: string): boolean => !/\s/.test(title) && /\d\.\d+-(?:alpha|beta|rc|canary|nightly|dev|next|preview|pre)(?![a-z])/i.test(title)

export interface Offer extends Entry { source: string }

/** The entries of the last 7 days that no handed-in brief of this project was offered yet, the newest of each source in turns. `fresh`: how many each feed had, before the limits. `left`: how many the limits left out. */
export function chooseEntries(store: Store, projectId: string, feeds: readonly ReadFeed[]): { offers: Offer[]; fresh: number[]; left: number } {
  const since = store.now() - 7 * DAY_MS
  const seen = new Set(store.all<{ url: string }>('select o.url from feed_offer o join brief b on b.task_id=o.task_id join task t on t.id=o.task_id where t.project_id=?', projectId).map(o => o.url))
  const fresh = feeds.map(f => f.entries.flatMap((e): Offer[] => {
    if (e.at < since || seen.has(e.url) || isTestVersion(e.title)) return []
    seen.add(e.url)
    return [{ ...e, source: f.name }]
  }))
  const offers = Array.from({ length: MAX_OF_SOURCE }, (_, turn) => fresh.flatMap(list => list[turn] ?? [])).flat().slice(0, MAX_ENTRIES)
  return { offers, fresh: fresh.map(list => list.length), left: fresh.reduce((n, list) => n + list.length, 0) - offers.length }
}
/** Only inside write(). */
export function keepOffers(store: Store, taskId: string, offers: readonly Offer[]): void {
  for (const o of offers) store.run('insert into feed_offer(task_id,url) values(?,?) on conflict do nothing', taskId, o.url)
}

/** The titles of the stories of the last 14 days, newest first. */
export const earlierTitles = (store: Store, projectId: string): string[] => store.all<{ title: string }>(
  'select s.title from brief_story s join brief b on b.id=s.brief_id join task t on t.id=b.task_id where t.project_id=? and b.created_at>=? order by b.created_at desc, b.rowid desc, s.nr', projectId, store.now() - 14 * DAY_MS).map(s => s.title)

/** The newest marks of the owner in this project, newest first. */
export const marksOf = (store: Store, projectId: string): string[] => store.all<{ mark: BriefMark | StoryMark; title: string; source: string | null }>(
  `select * from (
     select s.mark, s.title, s.source, s.marked_at, s.rowid r from brief_story s join brief b on b.id=s.brief_id join task t on t.id=b.task_id where t.project_id=? and s.mark is not null
     union all select b.mark, b.title, null, b.marked_at, b.rowid from brief b join task t on t.id=b.task_id where t.project_id=? and b.mark is not null
   ) order by marked_at desc, r desc limit ${MAX_MARKS}`, projectId, projectId)
  .map(m => m.source === null ? `${m.mark} brief: ${m.title}` : `${m.mark === 'more' ? 'more like' : 'less of'}: ${m.title} (${m.source})`)

// The brief.

export type NewBrief = Pick<BriefInfo, 'title' | 'intro'> & { stories: Omit<BriefStory, 'nr' | 'mark'>[] }

/** Keeps a text a text: no mark of Markdown, no HTML, and no address that a reader program makes a link of. */
const escape = (text: string): string => text
  .replace(/[\\`*_[\]<>&~|$]/g, '\\$&').replace(/:(?=\/\/)/g, '\\:').replace(/\b(www)\./gi, '$1\\.')
  .replace(/^[#+=-]/, '\\$&').replace(/^(\d+)([.)])/, '$1\\$2')
/** In <> only these could end the address early or be read as another character. */
const target = (url: string): string => `<${url.replaceAll('\\', '%5C').replace(/&(?=#?\w+;)/g, '&amp;')}>`

export const markdownOf = (b: NewBrief, failed: BriefInfo['failed']): string => `${[
  `# ${escape(b.title)}`,
  b.intro ? escape(b.intro) : '',
  ...b.stories.flatMap(s => [`## [${escape(s.title)}](${target(s.address)})`, `${escape(s.source)}, ${escape(s.topic)}`, escape(s.text), `Why it matters: ${escape(s.why)}`]),
  b.stories.length || b.intro ? '' : 'No stories today.',
  failed.length ? `Sources that could not be read:\n\n${failed.map(f => `- ${escape(f.address)}: ${escape(f.why)}`).join('\n')}` : '',
].filter(Boolean).join('\n\n')}\n`

/** Only inside write(), together with its file and the end of the task. */
export function saveBrief(store: Store, claim: Claim, day: string, versionId: string, b: NewBrief): void {
  const id = newId()
  store.run('insert into brief(id,task_id,file_version_id,day,title,intro,created_at) values(?,?,?,?,?,?,?)', id, claim.taskId, versionId, day, b.title, b.intro, store.now())
  for (const [i, s] of b.stories.entries()) {
    store.run('insert into brief_story(brief_id,nr,title,url,source,text,why,topic) values(?,?,?,?,?,?,?,?)', id, i + 1, s.title, s.address, s.source, s.text, s.why, s.topic)
  }
  store.event('brief.saved', { taskId: claim.taskId, runId: claim.runId }, { brief: id, stories: b.stories.length })
}

type BriefRow = Omit<BriefInfo, 'stories' | 'failed'>
const BRIEF = `select b.id, t.project_id projectId, b.task_id taskId, t.thread_id threadId, b.file_version_id versionId, b.day, b.created_at createdAt, b.title, b.intro, b.mark from brief b join task t on t.id=b.task_id`
const infoOf = (store: Store, b: BriefRow): BriefInfo => ({
  ...b, failed: failedSources(store, b.taskId),
  stories: store.all<BriefStory>('select nr, title, url address, source, text, why, topic, mark from brief_story where brief_id=? order by nr', b.id),
})
export function mustBrief(store: Store, id: string): BriefInfo {
  const b = store.get<BriefRow>(`${BRIEF} where b.id=?`, id)
  if (!b) throw new OwnerError('not_found', 'There is no such brief.')
  return infoOf(store, b)
}
export function briefsOf(store: Store, projectId: string): BriefInfo[] {
  if (!store.get('select 1 from project where id=?', projectId)) throw new OwnerError('not_found', 'There is no such project.')
  return store.all<BriefRow>(`${BRIEF} where t.project_id=? order by b.created_at desc, b.rowid desc limit ${MAX_BRIEFS}`, projectId).map(b => infoOf(store, b))
}

/** One page of the briefs of all projects, newest first, without their stories. `after`: the last brief of the page before. */
export function briefList(store: Store, { projectId, after, limit }: { projectId: string | null; after: string | null; limit: number }): PluginBriefsData {
  if (after !== null) mustBrief(store, after)
  const rows = store.all<PluginBriefsData['briefs'][number]>(
    `select b.id, b.title, b.day, b.created_at createdAt, p.id projectId, p.name projectName, b.mark from brief b join task t on t.id=b.task_id join project p on p.id=t.project_id
     where (? is null or p.id=?) and (? is null or (b.created_at, b.rowid) < (select created_at, rowid from brief where id=?)) order by b.created_at desc, b.rowid desc limit ?`, projectId, projectId, after, after, limit + 1)
  const briefs = rows.slice(0, limit)
  return { briefs, next: rows.length > limit ? briefs.at(-1)!.id : null }
}

// The marks. Only inside write(). Null takes one back, and the same one again changes nothing.

function markBrief(store: Store, id: string, mark: BriefMark | null): void {
  const { taskId } = mustBrief(store, id)
  if (store.run('update brief set mark=?, marked_at=? where id=? and mark is not ?', mark, mark && store.now(), id, mark)) store.event('brief.marked', { taskId }, { brief: id, mark })
}
function markStory(store: Store, id: string, nr: number, mark: StoryMark | null): void {
  const { taskId, stories } = mustBrief(store, id)
  if (!stories.some(s => s.nr === nr)) throw new OwnerError('not_found', 'There is no such story in this brief.')
  if (store.run('update brief_story set mark=?, marked_at=? where brief_id=? and nr=? and mark is not ?', mark, mark && store.now(), id, nr, mark)) store.event('brief.marked', { taskId }, { brief: id, story: nr, mark })
}

/** The same as an answer to a browser, for the routes of briefs and for the page of a plugin alike. */
export const saveBriefMark = (store: Store, requestId: string, by: string | null, id: string, mark: BriefMark | null) => once(store, requestId, by, ['mark-brief', id, mark ?? ''], () => {
  markBrief(store, id, mark)
  return { saved: true as const }
})
export const saveStoryMark = (store: Store, requestId: string, by: string | null, id: string, nr: number, mark: StoryMark | null) => once(store, requestId, by, ['mark-story', id, String(nr), mark ?? ''], () => {
  markStory(store, id, nr, mark)
  return { saved: true as const }
})
