// AI providers, their models, the test of a model, and who thinks with which one.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { NewModelAnswer, NewProviderAnswer, RemovedAnswer, SavedAnswer, TestModelAnswer } from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { once, seenRequest } from '../engine/owner.ts'
import { MAX_OUTPUT_TOKENS } from '../engine/runner.ts'
import type { Models } from '../models/store.ts'
import { apiKey, id, requestId } from './input.ts'

const Id = z.object({ id })
const Only = z.object({ requestId })
const line = (max: number) => z.string().trim().min(1, 'must not be empty').max(max, `must have at most ${max} characters`).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, 'must be one line of plain text')
/** Empty means that the service needs none. */
const Key = z.union([z.literal(''), apiKey], 'must be 8 to 500 plain characters without spaces, or empty')

const Provider = z.strictObject({ name: line(60), format: z.enum(['openai', 'anthropic']), address: z.string().max(1000), keyHeader: z.enum(['bearer', 'x-api-key']) })
const tokens = (min: number, max: number) => z.int('must be a whole number').min(min, `must be at least ${min}`).max(max, `must be at most ${max}`)
/** Up to $1000 for a million tokens, in micro-dollars. */
const price = z.int('must be a whole number of micro-dollars').min(0, 'must not be below zero').max(1_000_000_000, 'must be at most 1000 dollars')
const Model = z.strictObject({
  model: line(200), name: line(60),
  contextTokens: tokens(2000, 100_000_000), maxOutputTokens: tokens(256, MAX_OUTPUT_TOKENS),
  price: z.strictObject({ input: price, cachedInput: price, cacheWrite: price.nullable(), output: price }).nullable(),
  effort: z.enum(['minimal', 'low', 'medium', 'high', 'xhigh', 'max']).nullable(), extra: z.string().max(8000), promptCache: z.boolean(),
})

const NewProvider = z.object({ requestId, provider: Provider, key: Key, model: Model.optional() })
const ChangeProvider = z.object({ requestId, provider: Provider, key: Key.optional() })
const NewModel = z.object({ requestId, providerId: id, model: Model })
const ChangeModel = z.object({ requestId, model: Model })
const Choose = z.object({ requestId, agentId: id.nullable(), modelId: id.nullable() })

export function modelRoutes(app: FastifyInstance, { store }: Engine, models: Models): void {
  const saved = { saved: true as const }
  const removed = { removed: true as const }

  app.post('/api/providers', async (req): Promise<NewProviderAnswer> => {
    const { requestId, provider, key, model } = NewProvider.parse(req.body)
    return once(store, requestId, ['new-provider', JSON.stringify([provider, key, model])], () => models.addProvider(provider, key, model))
  })
  app.post('/api/providers/:id', async (req): Promise<SavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, provider, key } = ChangeProvider.parse(req.body)
    return once(store, requestId, ['provider', id, JSON.stringify([provider, key])], () => {
      models.changeProvider(id, provider, key)
      return saved
    })
  })
  app.post('/api/providers/:id/remove', async (req): Promise<RemovedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, ['remove-provider', id], () => {
      models.removeProvider(id)
      return removed
    })
  })
  app.post('/api/providers/:id/key/remove', async (req): Promise<RemovedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, ['remove-provider-key', id], () => {
      models.removeKey(id)
      return removed
    })
  })

  app.post('/api/models', async (req): Promise<NewModelAnswer> => {
    const { requestId, providerId, model } = NewModel.parse(req.body)
    return once(store, requestId, ['new-model', providerId, JSON.stringify(model)], () => ({ modelId: models.addModel(providerId, model) }))
  })
  app.post('/api/models/choose', async (req): Promise<SavedAnswer> => {
    const { requestId, agentId, modelId } = Choose.parse(req.body)
    return once(store, requestId, ['choose-model', agentId ?? '', modelId ?? ''], () => {
      models.choose(agentId, modelId)
      return saved
    })
  })
  app.post('/api/models/:id', async (req): Promise<SavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, model } = ChangeModel.parse(req.body)
    return once(store, requestId, ['model', id, JSON.stringify(model)], () => {
      models.changeModel(id, model)
      return saved
    })
  })
  app.post('/api/models/:id/remove', async (req): Promise<RemovedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, ['remove-model', id], () => {
      models.removeModel(id)
      return removed
    })
  })
  app.post('/api/models/:id/test', async (req): Promise<TestModelAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    const what = ['test-model', id]
    return seenRequest<Omit<TestModelAnswer, 'asOf'>>(store, requestId, what) ?? once(store, requestId, what, await models.test(id))
  })
}
