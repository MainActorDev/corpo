// The company as a process of its own, for the crash tests. The stand-ins for the services run in the test process.
import { openCompany } from './company.ts'
import type { FakeTavily } from './fakes.ts'

export interface CompanyPlan {
  /** Where z.ai is. Other providers are saved with their own address. */
  zai?: string
  tavily: string
  /** SIGKILL at the nth event of this type, in a task of this agent. */
  kill?: { event: string; agent?: string; data?: Record<string, unknown>; nth?: number; /** Before the change is saved, and not right after it. */ inside?: true }
  /** What the owner does at the start. The request id makes sure that it happens once. */
  post?: { project: string; text: string }
  answer?: string
  /** Picks in every open decision at the start. */
  pick?: 'A' | 'B'
}
const [dir = '', json = '{}'] = process.argv.slice(2)
const plan = JSON.parse(json) as CompanyPlan

const c = await openCompany({
  dir, account: false, saveKeys: false, ...(plan.zai ? { zai: { baseUrl: plan.zai } } : {}),
  tavily: { url: plan.tavily, usageUrl: plan.tavily } as FakeTavily,
  web: {
    openFeed: async (url: string) => ({ url, body: `<rss><channel><title>Feed</title><item><title>News</title><link>https://news.example/1</link><pubDate>${new Date().toUTCString()}</pubDate></item></channel></rss>` }),
    open: async (url: string) => ({ url, kind: 'html', body: `<title>${url}</title><p>What the page says.</p>`, cut: false }),
  } as unknown as import('./fakes.ts').FakeWeb,
})

let left = plan.kill?.nth ?? 1
c.engine.subscribe(e => {
  const k = plan.kill
  if (!k || k.inside || e.type !== k.event) return
  if (k.agent && c.store.get<{ n: string }>('select a.builtin n from task t join agent a on a.id=t.agent_id where t.id=?', e.taskId)?.n !== k.agent) return
  if (Object.entries(k.data ?? {}).some(([key, v]) => e.data[key] !== v)) return
  if (--left === 0) process.kill(process.pid, 'SIGKILL')
})
if (plan.kill?.inside) {
  const { event } = c.store
  c.store.event = (type, ...rest) => {
    if (type === plan.kill!.event) process.kill(process.pid, 'SIGKILL')
    event.call(c.store, type, ...rest)
  }
}
if (plan.post) c.engine.owner(null).postToProject('request-post', plan.post.project, plan.post.text)
if (plan.answer) for (const q of c.engine.openQuestions()) c.engine.answerQuestion(q.id, plan.answer)
if (plan.pick) for (const q of c.engine.openQuestions()) if (q.kind === 'decision') c.engine.owner(null).decide(`request-pick-${q.id}`, q.id, plan.pick, '')
c.engine.start()
while (c.store.get(`select 1 from run where state in ('queued','working') union all select 1 from look where state='open'`)) await new Promise(r => setTimeout(r, 5))
await c.close()
process.exit(0)
