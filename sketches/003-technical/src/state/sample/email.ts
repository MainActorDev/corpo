/** Says what is wrong with an address. Empty when it is fine. */
export function check(value: string): string {
  const email = value.trim()
  if (!email)
    return 'Enter your work email'
  if (!/^[^\s@]+@[^\s@]+$/.test(email))
    return 'Enter an address like you@company.com'
  if (!/\.[^\s@.]{2,}$/.test(email))
    return 'Add the ending, like .com'
  return ''
}
