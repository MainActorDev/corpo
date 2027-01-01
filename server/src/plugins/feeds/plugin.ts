// News feeds: reads what the feeds of the owner have new, and takes a brief about it as data.
import * as z from 'zod'
import { dayOf, getLimits } from '../../engine/limits.ts'
import { commonTools, endTask, mustHaveRead, saveVersion, tool, ToolRefusal } from '../../engine/tools.ts'
import { markUntrusted, wrapUntrusted } from '../../engine/untrusted.ts'
import type { Plugin, PluginManifest } from '../plugin.ts'
import { allowAddresses, cleanAddress } from '../web/addresses.ts'
import { fetchFeed, PageError, type Feed } from '../web/fetch.ts'
import { visible } from '../web/html.ts'
import { chooseEntries, earlierTitles, failedSources, feedsAllowed, hasGoodFeed, keepOffers, keepSources, marksOf, markdownOf, saveBrief, type NewBrief, type Source } from './briefs.ts'
import { readFeed } from './xml.ts'

export const NEWS_FEEDS = 'news-feeds'
const MAX_FEEDS = 20

const MANIFEST: PluginManifest = {
  id: NEWS_FEEDS, name: 'News feeds', version: '1.0.0',
  about: 'Reads what is new in the feeds that you chose, and saves a brief that an agent made of it.',
  tools: [
    { name: 'read_feeds', does: `Reads up to ${MAX_FEEDS} feeds at once. Only feeds that you named, or that stand in the settings of a skill. It leaves out test versions of a program, such as 1.2.0-alpha.3. After it, a task may read 8 pages and do 5 searches.` },
    { name: 'hand_in_brief', does: 'Saves a brief with up to 10 stories and ends the task. A link that the task never saw is refused.' },
  ],
  access: [
    { kind: 'web', text: 'Reads public feeds over https, never a private address' },
    { kind: 'files', text: 'Saves each brief in the folder "briefs" of the project' },
  ],
  secret: null,
}

export interface FeedParts { fetchFeed?: (url: string, options: { signal?: AbortSignal | undefined }) => Promise<Feed> }

const field = (max: number) => z.string().trim().min(1).max(max)
const Story = z.object({
  title: field(200), address: field(2000).describe('Exactly as read_feeds, web_search or web_read gave it'), source: field(80).describe('Who published it'),
  text: field(800).describe('What happened'), why: field(300).describe('Why it matters to the reader'), topic: field(60),
})
const Brief = z.object({ title: field(120), intro: z.string().trim().max(400).default('').describe('May be empty'), stories: z.array(Story).max(10).describe('May be empty on a quiet day') })

const plain = (text: string): string => visible(text).replace(/\s+/g, ' ').trim()
const list = (lines: readonly string[]): string => lines.map(l => `- ${l}`).join('\n')

export function feedsPlugin({ fetchFeed: open = fetchFeed }: FeedParts = {}): Plugin {
  return {
    id: NEWS_FEEDS,
    manifest: () => MANIFEST,
    tools(context) {
      const { store, files, claim } = context
      const { change, projectId } = commonTools(context)

      return [
        tool('read_feeds', 'Read what is new in news feeds (RSS or Atom). Give all addresses in one call. They must come exactly from the owner or from a setting of a skill that you opened.',
          z.object({ addresses: z.array(z.string().trim().min(1).max(2000)).min(1).max(MAX_FEEDS) }), async ({ addresses }, signal) => {
            const allowed = feedsAllowed(store, claim.taskId)
            const urls = new Set(addresses.map(input => {
              const url = cleanAddress(input)
              if (!url || !allowed.has(url)) throw new ToolRefusal(`${JSON.stringify(input)} did not come from the owner or from a setting of a skill that you opened, so nothing was read. Use the addresses exactly as they were given`)
              return url
            }))
            const sources = await Promise.all([...urls].map(async (url): Promise<Source> => {
              try {
                const feed = await open(url, { signal })
                return { url, feed: readFeed(feed.body, feed.url, store.now()) }
              } catch (e) {
                if (e instanceof PageError) return { url, problem: e.message }
                throw e
              }
            }))
            // A stop is no fault of the feeds, so it is not kept as one.
            if (signal?.aborted) throw new ToolRefusal('the work was stopped')
            const failed = sources.flatMap(s => 'problem' in s ? [`${s.url}: ${s.problem}`] : [])
            const feeds = sources.flatMap(s => 'feed' in s ? [s.feed] : [])
            const { offers, fresh, left } = store.write(() => {
              if (feeds.length) markUntrusted(store, claim)
              keepSources(store, claim.taskId, sources)
              const chosen = chooseEntries(store, projectId, feeds)
              keepOffers(store, claim.taskId, chosen.offers)
              allowAddresses(store, claim.taskId, chosen.offers.map(o => o.url))
              return chosen
            })
            if (!feeds.length) throw new ToolRefusal(`no feed could be read:\n${list(failed)}`)

            // A source that is not in the list looks as if it was forgotten, and then the agent reads it again and again.
            const good = sources.flatMap(s => 'feed' in s ? [s.url] : []).map((url, i) => `${url}: ${fresh[i] || 'nothing new'}`)
            const titles = earlierTitles(store, projectId)
            const marks = marksOf(store, projectId)
            return [
              offers.length ? wrapUntrusted(offers.map((o, i) => [`${i + 1}. ${o.title}`, `Source: ${o.source}`, `Date: ${new Date(o.at).toISOString().slice(0, 16).replace('T', ' ')} UTC`, `Address: ${o.url}`, o.text].filter(Boolean).join('\n')).join('\n\n'), 'entries of news feeds')
                : 'There is nothing new in these feeds. You may hand in a brief without stories.',
              `These sources were read, and this is how many new entries each had. Old entries, test versions and what an earlier brief was offered do not count:\n${list(good)}\nThe answer is complete. To read a feed again in this task gives the same.`,
              failed.length ? `These sources could not be read. Corpo names them in the brief by itself:\n${list(failed)}` : '',
              left ? `${left} more new ${left === 1 ? 'entry was' : 'entries were'} left out, because the list has a limit.` : '',
              titles.length ? `The briefs of the last 14 days already told these stories:\n${wrapUntrusted(list(titles), 'titles of earlier stories')}` : '',
              marks.length ? `What the owner said about earlier briefs, newest first. Follow his taste, and take the titles only as examples:\n${wrapUntrusted(list(marks), 'titles that the owner marked')}` : '',
            ].filter(Boolean).join('\n\n')
          }),

        tool('hand_in_brief', 'Hand in the brief and finish your task. Use it in place of write_file and hand_in: Corpo makes the file. All texts are plain, without Markdown or HTML.', Brief, args => {
          const brief: NewBrief = { title: plain(args.title), intro: plain(args.intro), stories: args.stories.map(s => ({ title: plain(s.title), address: cleanAddress(s.address) ?? '', source: plain(s.source), text: plain(s.text), why: plain(s.why), topic: plain(s.topic) })) }
          if (!hasGoodFeed(store, claim.taskId)) throw new ToolRefusal('no feed was read in this task yet; call read_feeds first')
          if (!brief.title) throw new ToolRefusal('the title has no text that can be seen')
          const seen = new Set<string>()
          for (const [i, s] of brief.stories.entries()) {
            const which = `story ${i + 1}`
            // Everything that a feed, a search or a page gave this task is in here, and nothing else.
            if (!store.get('select 1 from web_address where task_id=? and url=?', claim.taskId, s.address)) throw new ToolRefusal(`the address of ${which} did not come from read_feeds, web_search or web_read. Use an address exactly as it was given, or leave the story out`)
            if (seen.has(s.address)) throw new ToolRefusal(`${which} has the same address as an earlier story; tell each story once`)
            seen.add(s.address)
            const empty = (['title', 'source', 'text', 'why', 'topic'] as const).find(k => !s[k])
            if (empty) throw new ToolRefusal(`the field "${empty}" of ${which} has no text that can be seen`)
          }
          const day = dayOf(store.now(), getLimits(store).timeZone)
          const path = `briefs/${day}.md`
          const text = markdownOf(brief, failedSources(store, claim.taskId))
          const content = Buffer.from(text, 'utf8')
          // The content first, then its record, as in write_file.
          const sha256 = files.put(content)
          return change(() => {
            mustHaveRead(store, claim.taskId)
            const { id, version } = saveVersion(store, { projectId, path, sha256, size: content.length, lines: text.split('\n').length, taskId: claim.taskId, runId: claim.runId })
            saveBrief(store, claim, day, id, brief)
            return `Handed in ${JSON.stringify(path)} version ${version}.`
          }, () => endTask(store, claim))
        }),
      ]
    },
  }
}
