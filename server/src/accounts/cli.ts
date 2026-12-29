// Creates or resets the one owner account, on the server itself. No web page can do this.
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { join } from 'node:path'
import { dataPaths } from '../config.ts'
import { AlreadyRunningError, lockDatabase, openDatabase } from '../db/open.ts'
import { Store } from '../db/store.ts'
import { Refusal } from '../refusal.ts'
import { getAccount, newAuthenticatorKey, openAccountVault, saveAccount } from './account.ts'
import { base32, cleanCode, matchCode, otpauthLink } from './codes.ts'
import { PASSWORD_MAX, PASSWORD_MIN } from './passwords.ts'

const say = (text = '') => { process.stdout.write(`${text}\n`) }

/** Asks line by line. What is typed after ask(..., true) is not shown. */
function openPrompt() {
  let hidden = false
  const screen = new Writable({ write(chunk, _encoding, done) { if (!hidden) process.stdout.write(chunk); done() } })
  const lines = createInterface({ input: process.stdin, output: screen, terminal: process.stdin.isTTY === true, historySize: 0 })
  lines.on('SIGINT', () => {
    say()
    process.exit(130)
  })
  const typed = lines[Symbol.asyncIterator]()
  return {
    async ask(question: string, hide = false): Promise<string> {
      hidden = false
      lines.setPrompt(question)
      lines.prompt()
      hidden = hide
      const { value, done } = await typed.next()
      hidden = false
      if (hide || !process.stdin.isTTY) say()
      if (done) throw new Refusal('The input ended, so nothing was saved.')
      return value
    },
    close: () => lines.close(),
  }
}

async function main(command: string | undefined): Promise<void> {
  if (command !== 'create' && command !== 'reset') throw new Refusal('Use: pnpm account:create or pnpm account:reset')
  const { dataDir, keyFile } = dataPaths(process.env)
  const dbPath = join(dataDir, 'corpo.db')
  let unlock: () => void
  try { unlock = lockDatabase(dbPath) } catch (e) {
    if (e instanceof AlreadyRunningError) throw new Refusal('The Corpo server is running. Stop it first, then run this command again.')
    throw e
  }
  const db = openDatabase(dbPath)
  const prompt = openPrompt()
  try {
    const store = new Store(db, Date.now)
    const account = getAccount(store)
    if (command === 'create' && account) throw new Refusal('There is already an account. To replace its password, authenticator and backup codes, run: pnpm account:reset')
    if (command === 'reset' && !account) throw new Refusal('There is no account yet. Run: pnpm account:create')
    const vault = openAccountVault(store, keyFile)

    const name = account?.name ?? (await prompt.ask('Your name: ')).trim()
    if (!name || name.length > 200) throw new Refusal('The name must have 1 to 200 characters. Nothing was saved.')
    if (account) say(`New password and authenticator for ${name}. Every session ends.`)

    const password = await prompt.ask(`Password, at least ${PASSWORD_MIN} characters (not shown): `, true)
    if ([...password].length < PASSWORD_MIN) throw new Refusal(`The password must have at least ${PASSWORD_MIN} characters. Nothing was saved.`)
    if (password.length > PASSWORD_MAX) throw new Refusal(`The password must have at most ${PASSWORD_MAX} characters. Nothing was saved.`)
    if (await prompt.ask('The same password again: ', true) !== password) throw new Refusal('The two passwords are not the same. Nothing was saved.')

    const key = newAuthenticatorKey()
    say('\nAdd this key to your authenticator app:')
    say(`  ${base32(key).match(/.{4}/g)!.join(' ')}`)
    say(`or open this link on the device that has the app:\n  ${otpauthLink(name, key)}\n`)

    let usedStep: number | undefined
    for (let left = 5; usedStep === undefined; left--) {
      if (left === 0) throw new Refusal('The code was wrong five times. Check the clock of both devices. Nothing was saved.')
      usedStep = matchCode(key, cleanCode(await prompt.ask('The code that the app shows now: ')), Date.now(), 0)
      if (usedStep === undefined) say('This code is wrong. Wait for the next one and try again.')
    }

    const codes = await saveAccount(store, vault, { name, password, key, usedStep })
    say('\nSaved. Your backup codes, each for one sign-in without the app. They are shown only now:')
    for (const code of codes) say(`  ${code}`)
    say(`\nKeep a copy of the master key somewhere else. Without it a backup cannot be opened:\n  ${keyFile}`)
    say('Start the server and sign in with the next code that the app shows.')
  } finally {
    prompt.close()
    db.close()
    unlock()
  }
}

try { await main(process.argv[2]) } catch (e) {
  console.error(e instanceof Refusal ? e.message : `This did not work: ${e instanceof Error ? e.message : 'unknown error'}`)
  process.exitCode = 1
}
