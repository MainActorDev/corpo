import type { FastifyError } from 'fastify'
import { ZodError } from 'zod'
import type { ApiError, ErrorCode } from '../api-types.ts'
import { OwnerError } from '../engine/errors.ts'
import { PluginProblem } from '../plugins/folder.ts'

/** Ends a request with a code for the web app and a sentence for the owner. */
export class Problem extends Error {
  readonly status: number
  readonly code: ErrorCode
  readonly retryAfter: number | undefined
  constructor(status: number, code: ErrorCode, message: string, retryAfter?: number) {
    super(message)
    this.name = 'Problem'
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

/** Turns any error into an answer. Text from an unexpected error is never sent, because it can hold project text. */
export function toProblem(e: unknown, bodyLimit = 256 * 1024): Problem {
  if (e instanceof Problem) return e
  if (e instanceof OwnerError) return new Problem(e.code === 'not_found' ? 404 : e.code === 'bad_input' ? 400 : 409, e.code, e.message)
  if (e instanceof PluginProblem) return new Problem(400, 'bad_input', e.message)
  if (e instanceof ZodError) return new Problem(400, 'bad_input', `This is not right: ${e.issues.map(i => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`)
  const status = (e as Partial<FastifyError>).statusCode ?? 500
  if (status === 413) return new Problem(413, 'too_large', `This is too large. A request may hold ${bodyLimit >= 1024 * 1024 ? `${bodyLimit / 1024 / 1024} MB` : `${bodyLimit / 1024} KB`}.`)
  if (status === 415) return new Problem(415, 'not_json', 'Send application/json.')
  if (status >= 400 && status < 500) return new Problem(400, 'bad_input', 'The request cannot be read.')
  return new Problem(500, 'internal', 'Something went wrong inside the server.')
}

export const answerOf = (p: Problem): ApiError => ({ error: p.code, message: p.message })
