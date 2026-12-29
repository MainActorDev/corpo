import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { newAuthenticatorKey, openAccountVault } from '../src/accounts/account.ts'
import { base32, codeAt, matchCode, otpauthLink, timeStep } from '../src/accounts/codes.ts'
import { argon2Runs, hashPassword, verifyPassword } from '../src/accounts/passwords.ts'
import { deviceName, IDLE_MS, MAX_MS } from '../src/accounts/sessions.ts'
import { IN_TOTAL, PER_ADDRESS, WINDOW_MS } from '../src/accounts/throttle.ts'
import { readConfig, readOrigin } from '../src/config.ts'
import { openVault } from '../src/secrets.ts'
import { tempDir } from './support/setup.ts'
import { browser, NAME, openSite, PASSWORD, sameOrigin, signedIn, type Site, type SiteOptions } from './support/web.ts'

const open = new Set<Site>()
afterEach(async () => {
  for (const s of open) await s.close()
  open.clear()
})
async function site(options?: SiteOptions): Promise<Site> {
  const s = await openSite(options)
  open.add(s)
  return s
}
/** A clock that only the test moves. */
const clock = (start = 1_800_000_000_000) => {
  const c = { at: start, now: () => c.at }
  return c
}
const from = (s: Site, remoteAddress: string, body: object, headers: Record<string, string> = {}) =>
  s.app.inject({ method: 'POST', url: '/api/sign-in', remoteAddress, payload: body, headers: { ...sameOrigin(s.config.origin), ...headers } })
const wrong = { password: 'not the password', code: '000000' }

describe('authenticator codes', () => {
  it('match the test vectors of RFC 6238', () => {
    const key = Buffer.from('12345678901234567890')
    for (const [seconds, code] of [[59, '94287082'], [1111111109, '07081804'], [1111111111, '14050471'], [1234567890, '89005924'], [2000000000, '69279037'], [20000000000, '65353130']] as const) {
      expect(codeAt(key, timeStep(seconds * 1000), 8)).toBe(code)
      expect(codeAt(key, timeStep(seconds * 1000))).toBe(code.slice(2))
    }
  })

  it('allow one step of drift each way and no more', () => {
    const key = newAuthenticatorKey()
    const at = 1_800_000_000_000
    const step = timeStep(at)
    // Two steps can share a code by chance, so the code is looked up instead of assumed to be different.
    const near = [-1, 0, 1].map(d => codeAt(key, step + d))
    for (const d of [-1, 0, 1]) expect(matchCode(key, codeAt(key, step + d), at, 0)).toBeDefined()
    for (const d of [-3, -2, 2, 3]) if (!near.includes(codeAt(key, step + d))) expect(matchCode(key, codeAt(key, step + d), at, 0)).toBeUndefined()
    expect(matchCode(key, codeAt(key, step), at, step + 1)).toBeUndefined()
  })

  it('are shown as the text and link that apps read', () => {
    // RFC 4648 and the key of the RFC 6238 vectors.
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI')
    const link = new URL(otpauthLink('Olive Owner', Buffer.from('12345678901234567890')))
    expect(link.protocol + link.host + link.pathname).toBe('otpauth:totp/Corpo:Olive%20Owner')
    expect(Object.fromEntries(link.searchParams)).toEqual({ secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', issuer: 'Corpo', algorithm: 'SHA1', digits: '6', period: '30' })
  })

  it('work once each, also when sent twice at the same moment', async () => {
    const time = clock()
    const s = await site({ now: time.now })
    const right = { password: PASSWORD, code: s.code() }
    const both = await Promise.all([from(s, '10.0.0.1', right), from(s, '10.0.0.2', right)])
    expect(both.map(r => r.statusCode).sort()).toEqual([200, 401])
    // Neither the same code nor the one before it.
    expect((await from(s, '10.0.0.3', right)).statusCode).toBe(401)
    expect((await from(s, '10.0.0.3', { ...right, code: s.code(-1) })).statusCode).toBe(401)
    time.at += 30_000
    expect((await from(s, '10.0.0.3', { ...right, code: s.code() })).statusCode).toBe(200)
  })

  it('have ten backup codes that work once each and are stored as checksums', async () => {
    const s = await site()
    expect(new Set(s.backupCodes).size).toBe(10)
    const typed = s.backupCodes[0]!.toLowerCase().replaceAll('-', ' ')
    expect((await from(s, '10.0.0.1', { password: PASSWORD, code: typed })).statusCode).toBe(200)
    expect((await from(s, '10.0.0.1', { password: PASSWORD, code: s.backupCodes[0]! })).statusCode).toBe(401)
    const b = await signedIn(s, 1)
    expect((await b.get('/api/me')).json()).toMatchObject({ signedIn: true, name: NAME, backupCodesLeft: 8 })
  })
})

describe('signing in', () => {
  it('gives one answer and costs one hash, whatever was wrong', async () => {
    const s = await site()
    const right = { password: PASSWORD, code: s.code() }
    const answers = []
    for (const body of [{ ...right, password: 'wrong password' }, { password: 'wrong password', code: '12' }, { ...right, code: '12' }, { ...right, code: 'AAAA-AAAA-AAAA-AAAA' }]) {
      const before = argon2Runs.count
      const res = await from(s, '10.0.0.1', body)
      expect(argon2Runs.count - before).toBe(1)
      expect(res.cookies).toEqual([])
      answers.push([res.statusCode, res.body])
    }
    expect(new Set(answers.map(a => JSON.stringify(a))).size).toBe(1)
    expect(answers[0]![0]).toBe(401)
    // A wrong password does not use up the code.
    const ok = await from(s, '10.0.0.1', right)
    expect([ok.statusCode, ok.json()]).toEqual([200, { name: NAME }])
  })

  it('needs no name, and one that is sent anyway changes nothing', async () => {
    const s = await site()
    for (const [i, name] of [NAME, 'Somebody', '', 5].entries()) {
      expect((await from(s, '10.0.0.1', { name, password: PASSWORD, code: s.backupCodes[i]! })).statusCode).toBe(200)
      expect((await from(s, '10.0.0.1', { name, password: 'wrong password', code: s.backupCodes[9]! })).statusCode).toBe(401)
    }
  })

  it('says that there is no account yet, and offers no way to make one', async () => {
    const s = await site({ account: false })
    const res = await from(s, '10.0.0.1', wrong)
    expect([res.statusCode, res.json().error]).toEqual([409, 'no_account'])
    expect((await browser(s.app).get('/api/me')).json()).toEqual({ signedIn: false, hasAccount: false })
    expect(s.app.routeList.filter(r => /account/i.test(r))).toEqual([])
  })

  it('verifies only hashes it can read, with bounds', async () => {
    const hash = await hashPassword('correct horse battery')
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/)
    expect(await verifyPassword('correct horse battery', hash)).toBe(true)
    expect(await verifyPassword('correct horse batterz', hash)).toBe(false)
    expect(await verifyPassword('x', hash.replace('m=19456', 'm=9999999'))).toBe(false)
    expect(await verifyPassword('x', 'nonsense')).toBe(false)
  })
})

describe('the limit on wrong tries', () => {
  it('stops one address after five, before any hash, and lets it try again later', async () => {
    const time = clock()
    const s = await site({ now: time.now })
    for (let i = 0; i < PER_ADDRESS; i++) expect((await from(s, '10.0.0.1', wrong)).statusCode).toBe(401)
    const before = argon2Runs.count
    const right = { password: PASSWORD, code: s.code() }
    const refused = await from(s, '10.0.0.1', right)
    expect([refused.statusCode, refused.json().error, refused.headers['retry-after']]).toEqual([429, 'too_many_tries', String(WINDOW_MS / 1000)])
    expect(argon2Runs.count).toBe(before)
    expect((await from(s, '10.0.0.2', right)).statusCode).toBe(200)
    time.at += WINDOW_MS
    expect((await from(s, '10.0.0.1', { ...right, code: s.code() })).statusCode).toBe(200)
  })

  it('stops everyone after twenty, also after a restart, but not a session that exists', async () => {
    const s = await site()
    const b = await signedIn(s)
    for (let i = 0; i < IN_TOTAL; i++) expect((await from(s, `10.0.1.${i}`, wrong)).statusCode).toBe(401)
    expect((await from(s, '10.0.2.1', wrong)).statusCode).toBe(429)
    expect((await b.get('/api/projects')).statusCode).toBe(200)
    await s.close()

    const again = await site({ dir: s.dir, account: false })
    const before = argon2Runs.count
    expect((await from(again, '10.0.2.2', { password: PASSWORD, code: s.code() })).statusCode).toBe(429)
    expect(argon2Runs.count).toBe(before)
    const kept = browser(again.app)
    kept.cookie = b.cookie
    expect((await kept.get('/api/projects')).statusCode).toBe(200)
  })

  it('cannot be passed by many tries at once', async () => {
    const s = await site()
    const before = argon2Runs.count
    const all = await Promise.all(Array.from({ length: 12 }, () => from(s, '10.0.0.1', wrong)))
    expect(all.filter(r => r.statusCode === 401)).toHaveLength(PER_ADDRESS)
    expect(all.filter(r => r.statusCode === 429)).toHaveLength(12 - PER_ADDRESS)
    expect(argon2Runs.count - before).toBe(PER_ADDRESS)
  })

  it.each([
    ['ignores what a client says about its address', false, 429],
    ['uses the address that the one trusted proxy saw', true, 401],
  ])('%s', async (_name, trustProxy, sixth) => {
    const s = await site({ trustProxy })
    for (let i = 0; i < PER_ADDRESS; i++) await from(s, '127.0.0.1', wrong, { 'x-forwarded-for': `10.9.9.9, 10.0.3.${i}` })
    expect((await from(s, '127.0.0.1', wrong, { 'x-forwarded-for': '10.9.9.9, 10.0.3.99' })).statusCode).toBe(sixth)
    // The part that the client wrote itself never helps.
    if (trustProxy) {
      for (let i = 0; i < PER_ADDRESS; i++) await from(s, '127.0.0.1', wrong, { 'x-forwarded-for': `10.8.8.${i}, 10.0.4.1` })
      expect((await from(s, '127.0.0.1', wrong, { 'x-forwarded-for': '10.8.8.77, 10.0.4.1' })).statusCode).toBe(429)
    }
  })
})

describe('the cookie and the address', () => {
  it.each([
    ['https://corpo.example', '__Host-corpo', true],
    ['http://127.0.0.1:4180', 'corpo', false],
    ['http://localhost:4180', 'corpo', false],
    ['http://[::1]:4180', 'corpo', false],
  ])('for %s is %s', async (origin, name, secure) => {
    const s = await site({ origin })
    const res = await browser(s.app, origin).post('/api/sign-in', { password: PASSWORD, code: s.code() })
    expect(res.cookies).toHaveLength(1)
    const [cookie] = res.cookies
    expect(cookie).toMatchObject({ name, path: '/', httpOnly: true, sameSite: 'Strict', maxAge: IDLE_MS / 1000 })
    expect(cookie!.secure === true).toBe(secure)
    expect(cookie!.domain).toBeUndefined()
    expect(cookie!.value).toMatch(/^[\w-]{43}$/)
  })

  it.each(['http://corpo.example', 'http://192.168.1.5:4180', 'http://127.0.0.1.example', 'ftp://127.0.0.1', 'https://corpo.example/path', 'https://user@corpo.example', 'corpo.example', 'nonsense'])('refuses %s as the public address', origin => {
    expect(() => readOrigin(origin)).toThrow('CORPO_ORIGIN')
  })

  it('has safe defaults', () => {
    const c = readConfig({})
    expect(c).toMatchObject({ host: '127.0.0.1', port: 4180, origin: 'http://127.0.0.1:4180', trustProxy: false })
    expect(c.dataDir).toMatch(/\/data$/)
    expect(c.keyFile).toBe(join(c.dataDir, 'master.key'))
    expect(() => readConfig({ PORT: 'x' })).toThrow('PORT')
  })
})

describe('sessions', () => {
  it('last seven days after the last use and thirty days at most', async () => {
    const time = clock()
    const s = await site({ now: time.now })
    const start = time.at
    const b = await signedIn(s)
    time.at = start + IDLE_MS - 1
    const used = await b.get('/api/projects')
    expect(used.statusCode).toBe(200)
    // The browser is told about the later end as well.
    expect(used.cookies[0]).toMatchObject({ name: 'corpo', httpOnly: true, sameSite: 'Strict', maxAge: IDLE_MS / 1000 })
    // Within a minute nothing is written again.
    time.at += 1000
    expect((await b.get('/api/projects')).cookies).toEqual([])
    for (let at = start + 2 * IDLE_MS - 2; at < start + MAX_MS; at += IDLE_MS - 1) {
      time.at = at
      expect((await b.get('/api/projects')).statusCode).toBe(200)
    }
    time.at = start + MAX_MS - 1
    expect((await b.get('/api/projects')).statusCode).toBe(200)
    time.at = start + MAX_MS
    expect((await b.get('/api/projects')).statusCode).toBe(401)

    const idle = await signedIn(s, 1)
    time.at += IDLE_MS
    expect((await idle.get('/api/projects')).statusCode).toBe(401)
  })

  it('are new at each sign-in, listed by device, and end one by one or all others', async () => {
    const s = await site()
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
    const a = await signedIn(s, 0, { 'user-agent': mac })
    const [b, c, d] = [await signedIn(s, 1), await signedIn(s, 2), await signedIn(s, 3)]
    expect(new Set([a.cookie, b.cookie, c.cookie, d.cookie]).size).toBe(4)
    const { sessions, asOf } = (await a.get('/api/sessions')).json()
    expect(asOf).toMatch(/^\d+$/)
    expect(sessions).toHaveLength(4)
    expect(sessions.filter((x: { current: boolean }) => x.current)).toMatchObject([{ device: 'Safari on Mac' }])

    const { sessionId } = (await b.get('/api/me')).json()
    expect((await a.post(`/api/sessions/${sessionId}/end`)).json()).toEqual({ ended: 1 })
    expect((await a.post(`/api/sessions/${sessionId}/end`)).statusCode).toBe(404)
    expect((await b.get('/api/projects')).statusCode).toBe(401)
    expect((await c.get('/api/projects')).statusCode).toBe(200)

    expect((await a.post('/api/sessions/end-others')).json()).toEqual({ ended: 2 })
    expect((await c.get('/api/projects')).statusCode).toBe(401)
    expect((await d.get('/api/projects')).statusCode).toBe(401)
    expect((await a.get('/api/projects')).statusCode).toBe(200)

    const token = a.cookie
    expect((await a.post('/api/sign-out')).cookies).toMatchObject([{ name: 'corpo', value: '' }])
    a.cookie = token
    expect((await a.get('/api/projects')).statusCode).toBe(401)
  })

  it('replace the one that the same browser had', async () => {
    const s = await site()
    const b = await signedIn(s)
    const old = b.cookie
    await b.post('/api/sign-in', { password: PASSWORD, code: s.backupCodes[1]! })
    expect(b.cookie).not.toBe(old)
    expect((await b.get('/api/sessions')).json().sessions).toHaveLength(1)
  })

  it('name the device in plain words', () => {
    const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0 Safari/537.36'
    expect(deviceName(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Edg/144.0`)).toBe('Edge on Windows')
    expect(deviceName(`Mozilla/5.0 (Linux; Android 16) ${chrome}`)).toBe('Chrome on Android')
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile Safari/604.1')).toBe('Safari on iPhone')
    expect(deviceName('<script>')).toBe('Unknown device')
  })
})

describe('the master key', () => {
  it('is made once, for this user only, and seals each value for one purpose', () => {
    const file = join(tempDir(), 'deep', 'master.key')
    expect(() => openVault(file, false)).toThrow('master key is missing')
    const vault = openVault(file, true)
    expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(statSync(file).size).toBe(32)
    expect(readdirSync(join(file, '..'))).toEqual(['master.key'])
    const sealed = vault.seal('one', Buffer.from('secret'))
    expect(vault.seal('one', Buffer.from('secret'))).not.toBe(sealed)
    expect(openVault(file, false).open('one', sealed).toString()).toBe('secret')
    expect(() => vault.open('two', sealed)).toThrow()
    const last = sealed.at(-1) === 'A' ? 'Q' : 'A'
    expect(() => vault.open('one', sealed.slice(0, -1) + last)).toThrow()
  })

  it('must be there and be the right one when an account exists', async () => {
    const s = await site()
    await s.close()
    const again = await site({ dir: s.dir, account: false })
    const { store } = again.engine
    const { keyFile } = again.config
    const right = readFileSync(keyFile)
    writeFileSync(keyFile, Buffer.alloc(32, 7))
    expect(() => openAccountVault(store, keyFile)).toThrow('does not belong to this account')
    writeFileSync(keyFile, 'short')
    expect(() => openAccountVault(store, keyFile)).toThrow('must hold exactly 32 bytes')
    rmSync(keyFile)
    expect(() => openAccountVault(store, keyFile)).toThrow('master key is missing')
    expect(readdirSync(s.dir)).not.toContain('master.key')
    writeFileSync(keyFile, right)
    expect(() => openAccountVault(store, keyFile)).not.toThrow()
  })
})

describe('secrets', () => {
  it('are not in the database, the files or the logs', async () => {
    const lines: string[] = []
    const s = await site({ logger: { stream: { write: line => { lines.push(line) } } } })
    const code = s.code()
    const b = browser(s.app)
    await b.post('/api/sign-in', { password: PASSWORD, code })
    const token = b.cookie.split('=')[1]!
    await signedIn(s, 0)
    await from(s, '10.0.0.1', { name: NAME, password: 'planted-wrong-password', code: s.backupCodes[1]! })
    const projectId = s.engine.createProject('p')
    await b.post(`/api/projects/${projectId}/posts`, { requestId: 'request-1', text: 'marker-in-the-database' })
    await b.get('/api/planted-address?key=planted-address')
    // A mistake in our own code, with project text in its message.
    s.engine.openQuestions = () => { throw new Error('planted-error-text') }
    expect((await b.get('/api/questions')).json()).toEqual({ error: 'internal', message: 'Something went wrong inside the server.' })
    s.app.log.info('marker-in-the-logs')

    const everything = Buffer.concat(readdirSync(s.dir, { recursive: true, withFileTypes: true })
      .filter(f => f.isFile() && f.name !== 'master.key').map(f => readFileSync(join(f.parentPath, f.name))))
    const logs = Buffer.from(lines.join(''))
    const found = (where: Buffer, what: string | Buffer) => where.includes(what)
    // The same scan does find what is really there.
    expect(found(everything, 'marker-in-the-database')).toBe(true)
    expect(found(logs, 'marker-in-the-logs')).toBe(true)
    expect(found(logs, 'Error')).toBe(true)

    const master = readFileSync(s.config.keyFile)
    const secrets = [PASSWORD, 'planted-wrong-password', token, ...s.backupCodes, ...s.backupCodes.map(c => c.replaceAll('-', '')),
      ...[s.key, master].flatMap(k => [k, base32(k), k.toString('hex'), k.toString('base64'), k.toString('base64url')])]
    for (const secret of secrets) for (const where of [everything, logs]) expect(found(where, secret)).toBe(false)
    for (const text of [`"${code}"`, 'marker-in-the-database', 'planted-error-text', 'planted-address', NAME]) expect(found(logs, text)).toBe(false)
  })
})
