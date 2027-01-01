// The whole server with the real provider, plugin, agents and keys, against the stand-ins.
import { makeFirstAgents } from '../../src/agents/first.ts'
import type { ModelFields, ProviderFields } from '../../src/api-types.ts'
import { openModels, type Models } from '../../src/models/store.ts'
import { openKeys, type Keys } from '../../src/keys.ts'
import { feedsPlugin } from '../../src/plugins/feeds/plugin.ts'
import { webPlugin } from '../../src/plugins/web/plugin.ts'
import { searxngSearch } from '../../src/plugins/web/searxng.ts'
import { openSearchChoice } from '../../src/plugins/web/service.ts'
import { tavilySearch } from '../../src/plugins/web/tavily.ts'
import type { Engine } from '../../src/engine/engine.ts'
import { lead, type FakeSearxng, type FakeTavily, type FakeWeb, type FakeZai } from './fakes.ts'
import { GLM, ZAI, ZAI_ADDRESS } from './models.ts'
import { openSite, signedIn, type SiteOptions } from './web.ts'

export const ZAI_KEY = 'planted-zai-key-55c1d0a7'
export const TAVILY_KEY = 'planted-tavily-key-9be2'

export interface CompanyOptions extends Omit<SiteOptions, 'keys' | 'searxng'> { /** Stands in for z.ai at its real address. */ zai?: Pick<FakeZai, 'baseUrl'>; /** What the owner entered. Left out, it is z.ai with GLM-5.4. */ brain?: { provider: ProviderFields; key: string; model: ModelFields }; callMs?: number; tavily?: FakeTavily; /** Given, it is the chosen service. Else Tavily is. */ searxng?: FakeSearxng; web?: FakeWeb; saveKeys?: boolean }

export async function openCompany({ zai, brain = { provider: ZAI, key: ZAI_KEY, model: GLM }, callMs, tavily, searxng, web, saveKeys = true, engine, ...rest }: CompanyOptions) {
  if (zai) lead(ZAI_ADDRESS, zai.baseUrl)
  let keys: Keys
  let models: Models
  let opened: Engine
  const start = { address: searxng?.url ?? 'http://127.0.0.1:9', engines: ['google cse'] }
  const site = await openSite({
    ...rest, searxng: start.address,
    engine: {
      modelFor: (...asked) => models.forAgent(...asked),
      plugins: [webPlugin({
        searches: { searxng: searxngSearch({ address: () => openSearchChoice(opened.store, start).address() }), tavily: tavilySearch(() => keys.use('tavily'), tavily?.url ?? 'http://127.0.0.1:9/none') },
        ...(web ? { fetchPage: (url, o) => web.open(url, o) } : {}) }), feedsPlugin({ fetchFeed: (url, o) => web ? web.openFeed(url, o) : Promise.reject(new Error('A test without a web tried to read a feed')) })],
      ...engine,
    },
    modelsOf: (store, vault) => models = openModels(store, vault, { timeoutMs: callMs, testMs: 10_000 }),
    keysOf: (store, vault) => keys = openKeys(store, vault, { tavily: tavily?.usageUrl ?? 'http://127.0.0.1:9/none' }),
  })
  opened = site.engine
  const { store } = opened
  store.write(() => openSearchChoice(store, start).save(searxng ? 'searxng' : 'tavily'))
  makeFirstAgents(store)
  if (saveKeys) store.write(() => {
    if (models.defaultId() === null) models.addProvider(brain.provider, brain.key, brain.model)
    keys.save('tavily', TAVILY_KEY)
  })
  /** The ids of the first provider and model. */
  const first = () => ({ provider: models.providers()[0]!.id, model: models.models()[0]!.id })
  const agent = (builtin: string) => store.get<{ id: string }>('select id from agent where builtin=?', builtin)!.id
  return {
    ...site, keys: keys!, models: models!, store, first, brain,
    /** The owner enters another key. */
    saveKey: (key: string) => store.write(() => models.defaultId() === null ? void models.addProvider(brain.provider, key, brain.model) : models.changeProvider(first().provider, brain.provider, key)),
    researcher: agent('researcher'), designer: agent('designer'), manager: agent('product-manager'), coordinator: agent('coordinator'),
    /** A task without the coordinator. */
    give: (agentId: string, title: string, instructions: string, projectId = site.engine.createProject('p')) =>
      ({ projectId, ...site.engine.createTasks(projectId, [{ key: 'a', agentId, title, instructions }]).a! }),
    owner: (n = 0) => signedIn(site, n),
  }
}
export type Company = Awaited<ReturnType<typeof openCompany>>
