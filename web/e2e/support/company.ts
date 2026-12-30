// What a test does with the real program: keys, a project, a message.
import { expect, type Page } from '@playwright/test'
import type { KeyName, KeysAnswer, ModelsAnswer, NewProjectAnswer, NewProviderAnswer } from '../../../server/src/api-types.ts'
import { GLM, ZAI } from '../../../server/test/support/models.ts'
import type { Site } from './site.ts'
import { api, signIn } from './test.ts'

/** Invented, and unlike anything else on a page, so that a search for them finds only them. */
export const KEYS: Record<KeyName | 'zai', string> = { zai: 'planted-zai-3f9d1c77a0', tavily: 'planted-tavily-84be0252' }

/** Sends something over the API, from the page itself, as the app does. */
export const send = <T>(page: Page, url: string, body: object = {}): Promise<T> => page.evaluate(async ([to, json]) => {
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16)).join('')
  const res = await fetch(to!, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ requestId: `test-${id}`, ...JSON.parse(json!) as object }) })
  if (!res.ok) throw new Error(`${to} ${res.status} ${await res.text()}`)
  return res.json()
}, [url, JSON.stringify(body)]) as Promise<T>

export const theModels = (page: Page) => api<ModelsAnswer>(page, '/api/models')
/** z.ai with GLM-5.4, unless there is a provider already. */
export async function saveProvider(page: Page): Promise<void> {
  if ((await theModels(page)).providers.length === 0) await send<NewProviderAnswer>(page, '/api/providers', { provider: ZAI, key: KEYS.zai, model: GLM })
}
export async function testModel(page: Page): Promise<void> { await send(page, `/api/models/${(await theModels(page)).models[0]!.id}/test`) }
/** The key of the first provider. */
export async function removeModelKey(page: Page): Promise<void> { await send(page, `/api/providers/${(await theModels(page)).providers[0]!.id}/key/remove`) }
export async function saveKeys(page: Page): Promise<void> {
  await saveProvider(page)
  await send(page, '/api/keys/tavily', { key: KEYS.tavily })
}
export const makeProject = async (page: Page, name = 'Landing page', goal = 'A landing page that says what Corpo does'): Promise<string> =>
  (await send<NewProjectAnswer>(page, '/api/projects', { name, goal })).projectId
export const useTavily = (page: Page) => send(page, '/api/plugins/web-search/service', { service: 'tavily' })
/** Signed in, with both keys and one project. */
export async function ready(page: Page, site: Site): Promise<string> {
  await signIn(page, site)
  await saveKeys(page)
  return makeProject(page)
}
export const say = async (page: Page, text: string): Promise<void> => {
  await page.getByLabel('Message the project').fill(text)
  await page.getByLabel('Message the project').press('Enter')
  await expect(page.getByLabel('Message the project')).toHaveValue('')
}
export const keyOf = async (page: Page, name: KeyName) => (await api<KeysAnswer>(page, '/api/keys')).keys.find(k => k.name === name)!
