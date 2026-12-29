import * as z from 'zod'

export const id = z.string().min(1).max(100)
export const requestId = z.string().regex(/^[\w-]{8,100}$/, 'must be 8 to 100 letters, digits or dashes')
