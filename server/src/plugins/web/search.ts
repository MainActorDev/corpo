// What every search service has in common.

export interface Found { title: string; url: string; text: string }
export interface SearchAnswer { results: Found[]; /** Null when the service did not say. */ credits: number | null }
/** Finds pages. Throws a SearchError. */
export type Search = (query: string, max: number, signal: AbortSignal | undefined) => Promise<SearchAnswer>

export class SearchError extends Error {
  /** False when it is certain that nothing was counted. */
  readonly billed: boolean
  constructor(message: string, billed: boolean) {
    super(message)
    this.name = 'SearchError'
    this.billed = billed
  }
}

export const HELP = 'Tell the owner, or go on without a search and say what you could not check.'
const MAX_BYTES = 4 * 1024 * 1024

export class TooLarge extends Error {}

/** The text of an answer, up to 4 MB. */
export async function readText(res: Response): Promise<string> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body ?? []) {
    chunks.push(chunk)
    if ((size += chunk.length) > MAX_BYTES) throw new TooLarge('too large')
  }
  return Buffer.concat(chunks).toString('utf8')
}
