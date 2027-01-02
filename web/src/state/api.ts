// One place that talks to the server. Every failure is a Problem with a sentence that may be shown.
import type { ApiError, ErrorCode } from '../../../server/src/api-types.ts'
import { heardFrom } from './clock.ts'

export class Problem extends Error {
  readonly code: ErrorCode | 'unreachable'
  constructor(code: ErrorCode | 'unreachable', message: string) {
    super(message)
    this.name = 'Problem'
    this.code = code
  }
}

const TIMEOUT_MS = 20_000
/** The test of a model is a real call, and one on the owner's own machine may have to be loaded first. */
const MODEL_TEST_MS = 75_000
/** The program of a plugin may need a minute to start, and Docker some seconds before and after it. */
const TRY_MS = 120_000
/** A busy computer lets Docker answer late. */
const DOCKER_MS = 50_000
/** A plugin can have several megabytes, and the connection can be slow. */
const UPLOAD_MS = 60_000
let onSignedOut = (): void => {}
/** What to do when any request finds that the session is over. */
export const whenSignedOut = (then: () => void): void => { onSignedOut = then }

const timeFor = (url: string): number | undefined => /^\/api\/models\/.+\/test$/.test(url) ? MODEL_TEST_MS : /^\/api\/plugins\/[^/]+\/try$/.test(url) ? TRY_MS : url.startsWith('/api/containers') ? DOCKER_MS : undefined

async function ask(url: string, init: RequestInit = {}, ms = TIMEOUT_MS): Promise<Response> {
  const sentAt = Date.now()
  let res: Response
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeFor(url) ?? ms) })
  } catch {
    throw new Problem('unreachable', 'The server cannot be reached.')
  }
  heardFrom(res.headers.get('date'), sentAt, Date.now())
  if (res.ok) return res
  const said = await res.json().catch(() => null) as ApiError | null
  // Without an answer of ours, something in front of the server spoke, for example a proxy while the server restarts.
  if (!said?.error) throw new Problem('unreachable', 'The server cannot be reached.')
  if (said.error === 'not_signed_in') onSignedOut()
  throw new Problem(said.error, said.message)
}

async function read<T>(work: Promise<Response>, how: (res: Response) => Promise<T>): Promise<T> {
  const res = await work
  try { return await how(res) } catch { throw new Problem('unreachable', 'The connection was lost before the whole answer came.') }
}

export const get = <T>(url: string): Promise<T> => read(ask(url), res => res.json() as Promise<T>)
export const getText = (url: string): Promise<string> => read(ask(url), res => res.text())
export const post = <T>(url: string, body: object = {}): Promise<T> =>
  read(ask(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), res => res.json() as Promise<T>)
/** The type is always this one, also when the browser calls the file something else. */
export const postZip = <T>(url: string, zip: Uint8Array<ArrayBuffer>): Promise<T> =>
  read(ask(url, { method: 'POST', headers: { 'content-type': 'application/zip' }, body: zip }, UPLOAD_MS), res => res.json() as Promise<T>)

export const problemOf = (e: unknown): Problem => e instanceof Problem ? e : new Problem('internal', 'Something went wrong on this page.')
