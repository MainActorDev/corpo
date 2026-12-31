// What the settings pages show, read from the database at one moment.
import type { AgentInfo, LimitsAnswer, LimitValues, ModelsAnswer, PluginsAnswer, SpendAnswer, SpendSum, KeysAnswer } from '../api-types.ts'
import { mayGetPlugins } from '../engine/coordinator.ts'
import type { Engine } from '../engine/engine.ts'
import type { Store } from '../db/store.ts'
import { dayLimit, dayOf, getLimits, measuredOf, measuredOnDay, startOfDay, type Limits } from '../engine/limits.ts'
import type { Keys } from '../keys.ts'
import { MODEL_OF_AGENT, type Models } from '../models/store.ts'
import { mayUse } from '../plugins/access.ts'
import { WEB_SEARCH } from '../plugins/web/plugin.ts'
import { chosenService, type SearchChoice } from '../plugins/web/service.ts'

const DAYS = 30
const DAY_MS = 24 * 60 * 60_000

export const BOUNDS: LimitsAnswer['bounds'] = {
  taskMs: { min: 60_000, max: DAY_MS },
  taskTokens: { min: 50_000, max: 20_000_000 },
  taskMicros: { min: 100_000, max: 100_000_000 },
  dayMicros: { min: 100_000, max: 1_000_000_000 },
  atOnce: { min: 1, max: 5 },
}

export const limitValues = (l: Limits): LimitValues =>
  ({ taskMs: l.runMs, taskTokens: l.runTokens, taskMicros: l.runMicros, dayMicros: l.dayMicros, atOnce: l.atOnce, timeZone: l.timeZone })

/** The day `back` days before this one. Counted on the calendar, so a change of the clock does not matter. */
export const dayBefore = (day: string, back: number): string => new Date(Date.parse(`${day}T00:00:00Z`) - back * DAY_MS).toISOString().slice(0, 10)

/** Midnight of this week's Monday in the time zone of the owner. */
export function startOfWeek(store: Store): number {
  const { timeZone } = getLimits(store)
  const today = dayOf(store.now(), timeZone)
  return startOfDay(dayBefore(today, (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7), timeZone)
}

const SUMS = `count(*) calls,
  coalesce(sum(case when s.state='settled' then s.micros else 0 end),0) settledMicros, coalesce(sum(case when s.state<>'settled' then s.micros else 0 end),0) reservedMicros,
  coalesce(sum(s.tokens_in),0) tokensIn, coalesce(sum(s.tokens_cached),0) tokensCached, coalesce(sum(s.tokens_out),0) tokensOut,
  coalesce(sum(s.priced=1),0) priced, coalesce(sum(s.priced=0),0) unpriced`

const CHOSEN = `coalesce(a.model_id,(select json_extract(value,'$') from setting where key='default_model'))`
/** True when the next call of this agent goes to a model without a price. */
export const unpricedAgent = (store: Store, agentId: string): boolean =>
  store.get(`select 1 from agent a join model m on m.id=${CHOSEN} where a.id=? and m.price_in is null`, agentId) !== undefined
/** True when that is so for every agent. */
const noPrices = (store: Store): boolean =>
  store.get(`select 1 from agent a join model m on m.id=${CHOSEN} where m.price_in is null`) !== undefined
  && store.get(`select 1 from agent a join model m on m.id=${CHOSEN} where m.price_in is not null`) === undefined

type Sum = Omit<SpendSum, 'measured'> & { priced: number; unpriced: number }

export function settingsPages(engine: Engine, keys: Keys, models: Models, search: SearchChoice) {
  const { store } = engine
  return {
    keys: (): KeysAnswer => store.read(() => ({ keys: keys.list() })),

    models: (): ModelsAnswer => store.read(() => ({ providers: models.providers(), models: models.models(), defaultModel: models.defaultId(), defaultBackup: models.defaultBackup(), uses: models.uses() })),

    limits: (): LimitsAnswer => store.read(() => {
      const limits = getLimits(store)
      const day = dayOf(store.now(), limits.timeZone)
      return {
        limits: limitValues(limits), bounds: BOUNDS,
        today: { day, spentMicros: store.get<{ n: number }>('select coalesce(sum(micros),0) n from spend where day=?', day)!.n, limitMicros: dayLimit(store, day), measured: measuredOnDay(store, day, noPrices(store)) },
      }
    }),

    spend: (): SpendAnswer => store.read(() => {
      const { timeZone } = getLimits(store)
      const today = dayOf(store.now(), timeZone)
      const first = dayBefore(today, DAYS - 1)
      const none: Sum = { calls: 0, settledMicros: 0, reservedMicros: 0, tokensIn: 0, tokensCached: 0, tokensOut: 0, priced: 0, unpriced: 0 }
      const nothingHasAPrice = noPrices(store)
      const shown = <T extends Sum>({ priced, unpriced, ...sum }: T, noPriceAhead = nothingHasAPrice) => ({ ...sum, measured: measuredOf({ priced, unpriced }, noPriceAhead) })
      const byDay = new Map(store.all<Sum & { day: string }>(`select s.day, ${SUMS} from spend s where s.refused is null and s.day>=? group by s.day`, first).map(d => [d.day, d]))
      const month = today.slice(0, 7)
      return {
        timeZone,
        days: Array.from({ length: DAYS }, (_, i) => dayBefore(today, DAYS - 1 - i)).map(day => shown(byDay.get(day) ?? { day, ...none })),
        agents: store.all<Sum & AgentInfo>(
          `select a.id, a.name, ${MODEL_OF_AGENT} model, ${SUMS} from spend s join task t on t.id=s.task_id join agent a on a.id=t.agent_id
           where s.refused is null and s.day>=? group by a.id order by sum(s.micros) desc, a.name`, first).map(({ id, name, model, ...sum }) => ({ agent: { id, name, model }, ...shown(sum) })),
        models: store.all<Sum & { model: string }>(`select s.model, ${SUMS} from spend s where s.refused is null and s.day>=? group by s.model order by sum(s.micros) desc, s.model`, first).map(m => shown(m)),
        webSearch: {
          month, service: chosenService(store),
          ...store.get<{ searches: number; pages: number; credits: number }>(
            `select coalesce(sum(kind='search'),0) searches, coalesce(sum(kind='read'),0) pages, coalesce(sum(credits),0) credits from web_call where substr(day,1,7)=?`, month)!,
        },
      }
    }),

    plugins: (): PluginsAnswer => store.read(() => ({
      plugins: engine.plugins.map(p => p.manifest(store)).map(m => ({
        id: m.id, name: m.name, version: m.version, about: m.about, tools: m.tools, access: m.access,
        secret: m.secret && { name: m.secret, saved: keys.has(m.secret) },
        service: m.id === WEB_SEARCH ? search.info() : null,
        agents: mayGetPlugins(store).map(a => ({ ...a, allowed: mayUse(store, m.id, a.id) })),
      })),
    })),
  }
}
