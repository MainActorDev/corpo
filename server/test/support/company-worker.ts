// The company as a process of its own, for the crash tests. The stand-ins for the services run in the test process.
import { openCompany } from './company.ts'
import type { FakeTavily, FakeZai } from './fakes.ts'

export interface CompanyPlan {
  zai: string
  tavily: string
  /** SIGKILL at the nth event of this type, in a task of this agent. */
  kill?: { event: string; agent?: string; data?: Record<string, unknown>; nth?: number }
  /** What the owner does at the start. The request id makes sure that it happens once. */
  post?: { project: string; text: string }
  answer?: string
}
const [dir = '', json = '{}'] = process.argv.slice(2)
const plan = JSON.parse(json) as CompanyPlan

const c = await openCompany({
  dir, account: false, saveKeys: false,
  zai: { baseUrl: plan.zai, modelsUrl: plan.zai } as FakeZai, tavily: { url: plan.tavily, usageUrl: plan.tavily } as FakeTavily,
  web: { open: async (url: string) => ({ url, kind: 'html', body: `<title>${url}</title><p>What the page says.</p>`, cut: false }) } as unknown as import('./fakes.ts').FakeWeb,
})
if (!c.keys.has('zai')) c.store.write(() => { c.keys.save('zai', 'k'.repeat(10)); c.keys.save('tavily', 't'.repeat(10)) })

let left = plan.kill?.nth ?? 1
c.engine.subscribe(e => {
  const k = plan.kill
  if (!k || e.type !== k.event) return
  if (k.agent && c.store.get<{ n: string }>('select a.builtin n from task t join agent a on a.id=t.agent_id where t.id=?', e.taskId)?.n !== k.agent) return
  if (Object.entries(k.data ?? {}).some(([key, v]) => e.data[key] !== v)) return
  if (--left === 0) process.kill(process.pid, 'SIGKILL')
})
if (plan.post) c.engine.owner.postToProject('request-post', plan.post.project, plan.post.text)
if (plan.answer) for (const q of c.engine.openQuestions()) c.engine.answerQuestion(q.id, plan.answer)
c.engine.start()
while (c.store.get(`select 1 from run where state in ('queued','working')`)) await new Promise(r => setTimeout(r, 5))
await c.close()
process.exit(0)
