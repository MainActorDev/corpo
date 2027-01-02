export type OwnerErrorCode = 'not_found' | 'already_answered' | 'bad_input' | 'request_id_used' | 'in_use' | 'changed' | 'would_replace' | 'too_many_waiting'

/** The owner asked for something that cannot be done. The message is plain English and may be shown. */
export class OwnerError extends Error {
  readonly code: OwnerErrorCode
  constructor(code: OwnerErrorCode, message: string) {
    super(message)
    this.name = 'OwnerError'
    this.code = code
  }
}
