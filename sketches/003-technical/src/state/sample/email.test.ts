import { expect, test } from 'vitest'
import { check } from '../src/lib/email'

test('accepts a full address', () => {
  expect(check('sam@company.com')).toBe('')
})

test('ignores spaces around the address', () => {
  expect(check(' sam@company.com ')).toBe('')
})

test('asks for an address when empty', () => {
  expect(check('')).toBe('Enter your work email')
})

test('asks for the ending', () => {
  expect(check('sam@company')).toBe('Add the ending, like .com')
})
