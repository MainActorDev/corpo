// The real server with a shelf of plugins that belongs to the test, and with a stand-in for news feeds. The catalogue of Corpo
// itself has only real plugins, so those for tests can never be installed by an owner.
import { appendFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { demoWeb } from '../../../server/demo/web.ts'
import { makeFirstAgents } from '../../../server/src/agents/first.ts'
import { feedsPlugin } from '../../../server/src/plugins/feeds/plugin.ts'
import { webPlugin } from '../../../server/src/plugins/web/plugin.ts'
import { serve } from '../../../server/src/server.ts'

/** Every look at a feed finds four new entries, also after a restart: 1 to 4, then 5 to 8. */
const count = join(process.env.CORPO_E2E_DIR!, 'looks')
const feedOf = (url: string): string => {
  const { host } = new URL(url)
  appendFileSync(count, '.')
  const before = (readFileSync(count).length - 1) * 4
  const item = (n: number) => `<item><title>Entry ${n} of ${host}</title><link>https://${host}/entry-${n}</link><pubDate>${new Date(Date.now() - n * 60_000).toUTCString()}</pubDate><description>Short.</description></item>`
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>${host}</title>${[1, 2, 3, 4].map(n => item(before + n)).join('')}</channel></rss>`
}

await serve({
  catalogue: join(process.env.CORPO_E2E_DIR!, 'shelf'),
  plugins: [webPlugin(demoWeb), feedsPlugin({ fetchFeed: async url => ({ url, body: feedOf(url) }) })],
  prepare: engine => makeFirstAgents(engine.store),
})
