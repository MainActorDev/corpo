// The whole server with the real provider, plugin, agents and keys, against the stand-ins.
import { makeFirstAgents } from '../../src/agents/first.ts'
import { priceOf } from '../../src/models/catalog.ts'
import { openKeys, type Keys } from '../../src/keys.ts'
import { webPlugin } from '../../src/plugins/web/plugin.ts'
import { searxngSearch } from '../../src/plugins/web/searxng.ts'
import { openSearchChoice } from '../../src/plugins/web/service.ts'
import { tavilySearch } from '../../src/plugins/web/tavily.ts'
import { savedModels } from '../../src/server.ts'
import type { Engine } from '../../src/engine/engine.ts'
import type { FakeSearxng, FakeTavily, FakeWeb, FakeZai } from './fakes.ts'
import { openSite, signedIn, type SiteOptions } from './web.ts'

export const ZAI_KEY = 'planted-zai-key-55c1d0a7'
export const TAVILY_KEY = 'planted-tavily-key-9be2'

export interface CompanyOptions extends Omit<SiteOptions, 'keys' | 'searxng'> { zai: FakeZai; tavily?: FakeTavily; /** Given, it is the chosen service. Else Tavily is. */ searxng?: FakeSearxng; web?: FakeWeb; saveKeys?: boolean }

export async function openCompany({ zai, tavily, searxng, web, saveKeys = true, engine, ...rest }: CompanyOptions) {
  let keys: Keys
  let opened: Engine
  const start = { address: searxng?.url ?? 'http://127.0.0.1:9', engines: ['google cse'] }
  const site = await openSite({
    ...rest, searxng: start.address,
    engine: {
      providerFor: savedModels(() => keys, zai.baseUrl), priceOf,
      plugins: [webPlugin({
        searches: { searxng: searxngSearch({ address: () => openSearchChoice(opened.store, start).address() }), tavily: tavilySearch(() => keys.use('tavily'), tavily?.url ?? 'http://127.0.0.1:9/none') },
        ...(web ? { fetchPage: (url, o) => web.open(url, o) } : {}) })],
      ...engine,
    },
    keysOf: (store, vault) => keys = openKeys(store, vault, { zai: zai.modelsUrl, tavily: tavily?.usageUrl ?? 'http://127.0.0.1:9/none' }),
  })
  opened = site.engine
  const { store } = opened
  store.write(() => openSearchChoice(store, start).save(searxng ? 'searxng' : 'tavily'))
  makeFirstAgents(store)
  if (saveKeys) store.write(() => { keys.save('zai', ZAI_KEY); keys.save('tavily', TAVILY_KEY) })
  const agent = (builtin: string) => store.get<{ id: string }>('select id from agent where builtin=?', builtin)!.id
  return {
    ...site, keys: keys!, store,
    researcher: agent('researcher'), manager: agent('product-manager'), coordinator: agent('coordinator'),
    /** A task without the coordinator. */
    give: (agentId: string, title: string, instructions: string, projectId = site.engine.createProject('p')) =>
      ({ projectId, ...site.engine.createTasks(projectId, [{ key: 'a', agentId, title, instructions }]).a! }),
    owner: (n = 0) => signedIn(site, n),
  }
}
export type Company = Awaited<ReturnType<typeof openCompany>>
