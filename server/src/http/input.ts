import * as z from 'zod'

export const id = z.string().min(1).max(100)
export const requestId = z.string().regex(/^[\w-]{8,100}$/, 'must be 8 to 100 letters, digits or dashes')
export const line = (max: number, min = 1) => z.string().trim().min(min, 'must not be empty').max(max, `must have at most ${max} characters`).regex(/^[^\p{Cc}\p{Zl}\p{Zp}]*$/u, 'must be one line of plain text')
export const isTime = (text: string): boolean => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(text)
export const whole = (min: number, max: number) => z.int('must be a whole number').min(min, `must be at least ${min}`).max(max, `must be at most ${max}`)
/** It goes into a header, so it can hold only plain visible characters. The message never repeats what was typed. */
export const apiKey = z.string().trim().regex(/^[\x21-\x7e]{8,500}$/, 'must be 8 to 500 plain characters without spaces')
