import * as z from 'zod'

export const id = z.string().min(1).max(100)
export const requestId = z.string().regex(/^[\w-]{8,100}$/, 'must be 8 to 100 letters, digits or dashes')
/** It goes into a header, so it can hold only plain visible characters. The message never repeats what was typed. */
export const apiKey = z.string().trim().regex(/^[\x21-\x7e]{8,500}$/, 'must be 8 to 500 plain characters without spaces')
