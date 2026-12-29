// The stand-in for a model. It follows the script in the task's instructions and is as strict about the history as a real API.
import { ProviderError, type Provider, type ProviderMessage, type ProviderResponse, type Usage } from '@mainactordev/steward'

/** Throws like a real API when a tool call has no result, a result has no call, or an id is used twice. */
export function checkHistory(messages: readonly ProviderMessage[]): void {
  const bad = (why: string) => { throw new ProviderError(`400: ${why}`, 'PROVIDER_BAD_REQUEST', 400, false) }
  const [system, first, ...rest] = messages
  if (system?.role !== 'system' || first?.role !== 'user') bad('the history must start with system and user')
  let open: string[] = []
  const seen = new Set<string>()
  for (const m of rest) {
    if (m.role === 'tool') {
      if (!open.includes(m.tool_call_id ?? '')) bad('a tool result without a call')
      open = open.filter(id => id !== m.tool_call_id)
      continue
    }
    if (open.length) bad('a tool call without a result')
    if (!m.content && !m.tool_calls?.length) bad('an empty message')
    for (const c of m.tool_calls ?? []) {
      if (seen.has(c.id)) bad('a tool call id is used twice')
      seen.add(c.id)
      open.push(c.id)
    }
  }
  if (open.length) bad('a tool call without a result')
}

export const taskTitle = (messages: readonly ProviderMessage[]): string =>
  /^Your task: (.*)$/m.exec(messages[1]?.content ?? '')?.[1] ?? '?'

/**
 * The script is a line such as "SCRIPT write:a.md ask hand_in". Steps joined with "+" go out in one answer.
 * The next step is the first one that has no good result yet, so a cut step is done again.
 */
export function nextAnswer(messages: readonly ProviderMessage[], callId = (n: number) => `call_${n}`): ProviderMessage {
  const script = (/^SCRIPT (.*)$/m.exec(messages[1]?.content ?? '')?.[1] ?? 'hand_in').split(' ')
  const results = new Map(messages.filter(m => m.role === 'tool').map(m => [m.tool_call_id, m.content ?? '']))
  const turns = messages.filter(m => m.role === 'assistant')
  const done = turns.filter(m => !m.tool_calls?.length || m.tool_calls.every(c => !results.get(c.id)?.startsWith('error:'))).length
  const step = script[done] ?? 'hand_in'
  if (step === 'text') return { role: 'assistant', content: 'I am done.' }
  const tool_calls = step.split('+').map((part, i) => {
    const [name = '', arg = ''] = part.split(/:(.*)/s)
    const args: Record<string, unknown> =
      name === 'write' ? { path: arg, content: `Text of ${arg}, turn ${done}` }
      : name === 'read' ? { path: arg }
      : name === 'ask' ? { question: 'Which colour?', choices: ['Red', 'Blue'] }
      : {}
    const tool = { write: 'write_file', read: 'read_file', ask: 'ask_owner', list: 'list_files' }[name] ?? name
    return { id: callId(turns.length * 10 + i), type: 'function' as const, function: { name: tool, arguments: JSON.stringify(args) } }
  })
  return { role: 'assistant', content: null, tool_calls }
}

/** 10 tokens in, 5 out: with the test price, 10 + 5 * 2 = 20 micro-dollars. */
export const USAGE: Usage = { promptTokens: 10, completionTokens: 5 }
export const PRICE = { input: 1_000_000, cachedInput: 500_000, output: 2_000_000 }
export const CALL_COST = 20

export type Hook = (messages: ProviderMessage[], signal: AbortSignal | undefined) => void | Partial<ProviderResponse> | Promise<void | Partial<ProviderResponse>>

/** before() may wait, throw, kill the process, or replace parts of the answer. */
export function standIn(before: Hook = () => {}): Provider & { calls: ProviderMessage[][] } {
  const calls: ProviderMessage[][] = []
  return {
    model: 'stand-in',
    calls,
    async complete(messages, _tools, opts) {
      calls.push(structuredClone(messages))
      checkHistory(messages)
      const change = await before(messages, opts.signal)
      return { message: nextAnswer(messages), finishReason: 'tool_calls', usage: USAGE, ...change }
    },
  }
}
