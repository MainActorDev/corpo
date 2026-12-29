// Makes the account of a test server and prints what a test needs to sign in. The password exists only for this folder.
// node e2e/support/account.ts <data folder>
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { newAuthenticatorKey, openAccountVault, saveAccount } from '../../../server/src/accounts/account.ts'
import { timeStep } from '../../../server/src/accounts/codes.ts'
import { openEngine } from '../../../server/src/engine/engine.ts'

const dir = process.argv[2]!
const name = 'Olive Owner'
const password = randomBytes(12).toString('base64url')
const engine = openEngine({ dataDir: dir, providerFor: () => undefined, priceOf: () => undefined })
const key = newAuthenticatorKey()
const vault = openAccountVault(engine.store, join(dir, 'master.key'))
const backup = await saveAccount(engine.store, vault, { name, password, key, usedStep: timeStep(Date.now()) - 2 })
await engine.close()
console.log(JSON.stringify({ name, password, key: key.toString('hex'), backup }))
