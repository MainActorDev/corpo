// The addresses of services that the owner enters himself. Only he can set one, so it may lead to his own machine.
import { BlockList, isIP } from 'node:net'

const MAX_ADDRESS = 500

const near = new BlockList()
for (const [net, bits] of [['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) near.addSubnet(net, bits, 'ipv4')
near.addAddress('::1', 'ipv6')
near.addSubnet('fc00::', 7, 'ipv6')

/** This machine, a private address, or a name without a dot, such as that of a container. */
function isNear(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '')
  const kind = isIP(host)
  return kind ? near.check(host, kind === 6 ? 'ipv6' : 'ipv4') : !host.includes('.')
}

/** The address in one spelling, or in plain words why it cannot be used. */
export function serviceAddress(input: string, example: string): { address: string } | { refused: string } {
  const text = input.trim()
  let url: URL
  try { url = new URL(text) } catch { return { refused: `This is not a web address. Type one such as ${example}.` } }
  if (text.length > MAX_ADDRESS) return { refused: `The address is longer than ${MAX_ADDRESS} characters.` }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { refused: 'The address must start with http:// or https://.' }
  if (url.username || url.password || url.host === '' || /^[^/]*[/\\]+[^/\\?#]*@/.test(text)) return { refused: 'The address must not hold a name or a password.' }
  if (/[?#]/.test(text)) return { refused: 'The address must end before any ? or #.' }
  if (url.protocol === 'http:' && !isNear(url.hostname)) return { refused: 'Plain http is only for this machine, a private address or a name without a dot. Use https:// for any other.' }
  return { address: url.href.replace(/\/+$/, '') }
}
