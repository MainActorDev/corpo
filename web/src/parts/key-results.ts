// What a test of a key says, in words. Used under Secrets and on the page of Web search.
import type { KeyTestResult } from '../../../server/src/api-types.ts'
import type { State } from './states.ts'

export const keyResults: Record<KeyTestResult, { status: State, word: string, says: (who: string) => string }> = {
  works: { status: 'ok', word: 'Works', says: who => `${who} accepted the key. This does not show whether the account has credit.` },
  refused: { status: 'off', word: 'Refused', says: who => `${who} did not accept this key. Check that you copied all of it, or make a new one.` },
  unclear: { status: 'waiting', word: 'Not clear', says: who => `${who} answered, but did not say whether the key is right. Test it again later.` },
  unreachable: { status: 'waiting', word: 'Not reached', says: who => `${who} could not be reached, so the key is not tested. Check that the server is connected to the internet, then test again.` },
}
