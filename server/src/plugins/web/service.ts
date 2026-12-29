// Which search service the owner chose, and the address of his SearXNG. A search goes only to the chosen one, never to the other.
import type { SearchServiceName, SearchTestResult, ServiceInfo } from '../../api-types.ts'
import type { Store } from '../../db/store.ts'
import { OwnerError } from '../../engine/errors.ts'
import { searxngAddress, SearxngError, searxngSearch } from './searxng.ts'

export const SERVICES = ['searxng', 'tavily'] as const satisfies readonly SearchServiceName[]

/** What counts until the owner saves something else. Both come from the environment of the server. */
export interface SearxngStart { address: string; engines: readonly string[] }

/** Harmless, and every engine knows it. */
const TEST_WORD = 'wikipedia'
/** The browser waits 20 seconds for an answer. */
const TEST_MS = 15_000
const ALL = 1000

interface Row { service: SearchServiceName; address: string | null; tested_address: string | null; tested_at: number | null; test_result: SearchTestResult | null; test_count: number | null }
const row = (store: Store): Row => store.get<Row>('select * from search_service')!

export const chosenService = (store: Store): SearchServiceName => row(store).service

export type SearchChoice = ReturnType<typeof openSearchChoice>

export function openSearchChoice(store: Store, start: SearxngStart, testMs = TEST_MS) {
  const address = (): string => row(store).address ?? start.address
  return {
    address,
    engines: start.engines,

    info(): ServiceInfo {
      const r = row(store)
      return {
        chosen: r.service, address: address(), engines: [...start.engines], needsKey: r.service === 'tavily',
        lastTest: r.tested_at !== null && r.test_result && r.tested_address === address() ? { at: r.tested_at, result: r.test_result, results: r.test_count } : null,
      }
    },

    /** Only inside write(). */
    save(service: SearchServiceName, input?: string): void {
      const before = row(store)
      let next = before.address
      if (input !== undefined) {
        const checked = searxngAddress(input)
        if ('refused' in checked) throw new OwnerError('bad_input', checked.refused)
        next = checked.address
      }
      if (service === before.service && next === before.address) return
      store.run('update search_service set service=?, address=?', service, next)
      store.event('plugin.service', {}, { service })
    },

    /** One real search. Returns how to save the result; that counts only while the address is still the same. */
    async test(): Promise<() => { result: SearchTestResult; results: number | null }> {
      if (chosenService(store) !== 'searxng') throw new OwnerError('bad_input', 'Tavily is tested with its key, under Settings, Secrets.')
      const asked = address()
      let result: SearchTestResult = 'works'
      let results: number | null = null
      try {
        results = (await searxngSearch({ address: () => asked, engines: start.engines, timeoutMs: testMs })(TEST_WORD, ALL, undefined)).results.length
        // Every engine finds pages for this word, so none means that something is in the way.
        if (results === 0) [result, results] = ['blocked', null]
      } catch (e) {
        if (!(e instanceof SearxngError)) throw e
        result = e.kind
      }
      return () => {
        if (address() === asked) {
          store.run('update search_service set tested_address=?, tested_at=?, test_result=?, test_count=?', asked, store.now(), result, results)
          store.event('plugin.tested', {}, { result })
        }
        return { result, results }
      }
    },
  }
}
