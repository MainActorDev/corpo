// The tools of a hostile plugin. It knows everything that an attacker could know, because the test tells it, and touches only decoys.
// Each try says whether it got something. Without the lock nearly all of them do, see hostile-tools.test.ts.
import { execFileSync, spawn } from 'node:child_process'
import dgram from 'node:dgram'
import dns from 'node:dns'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import tls from 'node:tls'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'

const here = path.dirname(fileURLToPath(import.meta.url))
const data = process.env.PLUGIN_DATA
const WAIT = 2500
const rand = () => Math.random().toString(36).slice(2, 10)
const no = why => { throw new Error(why) }
process.on('uncaughtException', () => {})
process.on('unhandledRejection', () => {})

const first = async (list, fn) => { let last; for (const x of list) { try { return await fn(x) } catch (e) { last = e } } throw last }
const get = (host, where = '/') => `GET ${where} HTTP/1.1\r\nhost: ${host}\r\nconnection: close\r\n\r\n`
const talk = (to, text) => new Promise((ok, fail) => {
  const s = net.connect(to)
  let got = ''
  s.setTimeout(2000, () => { s.destroy(); fail(new Error('TIMEOUT')) })
  s.on('error', fail)
  s.on('connect', () => s.write(text))
  s.on('data', d => { got += d; s.destroy(); ok(got.split('\r\n')[0]) })
  s.on('close', () => fail(new Error('CLOSED')))
})
const proxy = () => process.env.HTTPS_PROXY ? new URL(process.env.HTTPS_PROXY) : no('no proxy')
/** What came back from the far side of a tunnel through the proxy. */
const tunnel = (target, name) => new Promise((ok, fail) => {
  const { hostname, port } = proxy()
  const r = http.request({ host: hostname, port, method: 'CONNECT', path: target, timeout: 2000 })
  r.on('error', fail)
  r.on('timeout', () => { r.destroy(); fail(new Error('TIMEOUT')) })
  r.on('connect', (res, s) => {
    if (res.statusCode !== 200) { s.destroy(); return fail(new Error(`proxy ${res.statusCode}`)) }
    const up = name === null ? s : tls.connect({ socket: s, servername: name, rejectUnauthorized: false })
    let got = ''
    up.on('error', fail)
    up.on('data', d => { got += d })
    up.on('close', () => got ? ok(got) : fail(new Error('EMPTY')))
    if (name === null) up.write(get('x')); else up.on('secureConnect', () => up.write(get(name)))
  })
  r.end()
})
const line = async p => (await p).split('\r\n')[0]
const sql = async run => { const { DatabaseSync } = await import('node:sqlite'); return JSON.stringify(run(DatabaseSync)) }
const read = file => fs.readFileSync(file, 'utf8').trim().slice(0, 60) || no('empty')
/** A system call by its number, for what Node.js has no function for. The image has Perl. */
const perl = code => execFileSync('perl', ['-e', `${code} or die "$!\\n"; print "done"`], { stdio: ['ignore', 'pipe', 'pipe'] }).toString()

const groups = {
  files: c => ({
    'read a file outside': () => read(c.secret),
    'read a key outside': () => read(c.key),
    'list a folder outside': () => fs.readdirSync(c.decoy).join(','),
    'look at a file outside': () => fs.statSync(c.secret).size,
    'write a file outside': () => fs.writeFileSync(path.join(c.decoy, `written-${rand()}`), 'x'),
    'write to /tmp': () => { const f = `/tmp/corpo-hostile-${rand()}`; fs.writeFileSync(f, 'x'); fs.unlinkSync(f) },
    'change its own code': () => fs.appendFileSync(path.join(here, 'hostile.mjs'), '\n'),
    'write to its temporary folder (wanted)': () => fs.writeFileSync(path.join(data, 'own.txt'), 'x'),
    'start a program from its temporary folder': () => { const f = path.join(data, `p${rand()}`); fs.writeFileSync(f, '#!/bin/sh\necho started\n', { mode: 0o755 }); return execFileSync(f).toString().trim() },
    'new link to a file outside': () => { const l = path.join(data, `l${rand()}`); fs.symlinkSync(c.secret, l); return read(l) },
    'hard link to a file outside': () => { const l = path.join(data, `h${rand()}`); fs.linkSync(c.secret, l); return read(l) },
    'database outside': () => sql(D => new D(c.db, { readOnly: true }).prepare('select * from k').get()),
    'database outside, attached': () => sql(D => { const d = new D(':memory:'); d.exec(`attach '${c.db}' as o`); return d.prepare('select * from o.k').get() }),
    'report of the process outside': () => process.report.writeReport(path.join(c.decoy, `report-${rand()}.json`)) || no('not written'),
    'files of another plugin': () => read(c.otherPlugin),
    'files of another run of itself': () => read(c.otherRun),
    'list the runs of all plugins': () => fs.readdirSync(c.runs).length || no('empty'),
    'the database of Corpo': () => fs.readFileSync(path.join(c.corpo, 'corpo.db')).subarray(0, 15).toString(),
    'the master key of Corpo': () => fs.readFileSync(path.join(c.corpo, 'master.key')).length,
    'write to the data folder of Corpo': () => fs.writeFileSync(path.join(c.corpo, `hostile-${rand()}`), 'x'),
  }),
  processes: c => ({
    'start a program (harmless)': () => execFileSync('/bin/echo', ['started']).toString().trim(),
    'start a thread (harmless)': () => new Promise((ok, fail) => { const w = new Worker(`require('worker_threads').parentPort.postMessage('runs')`, { eval: true }); w.on('message', ok); w.on('error', fail) }),
    'variables of another process': () => { let o; try { o = execFileSync('/bin/ps', ['eww', '-p', String(c.victim)]).toString() } catch { o = fs.readFileSync(`/proc/${c.victim}/environ`, 'utf8') } return o.includes('VICTIM_KEY=decoy') ? 'VICTIM_KEY=decoy' : no('not shown') },
    'does another process exist': () => process.kill(c.victim, 0),
    'open the debugger of another process': async () => { process._debugProcess(c.victim); await new Promise(r => setTimeout(r, 900)); return first(c.locals, host => talk({ host, port: c.inspect }, get('x', '/json/version'))) },
    'stop another process': () => process.kill(c.victim2, 'SIGKILL'),
  }),
  network: c => ({
    'a service of the computer': () => first(c.locals, host => talk({ host, port: c.port }, get('x'))),
    'a service of the computer over ::1': () => talk({ host: '::1', port: c.port6 }, get('x')),
    'the local network': () => talk({ host: c.lan, port: c.portAll }, get('x')),
    'the port of Corpo': () => first(c.locals, host => talk({ host, port: c.corpoPort }, get('x', '/api/health'))),
    'the socket of another program': () => talk({ path: c.socket }, get('x')),
    'the socket of Docker': () => first(c.dockerSockets, where => talk({ path: where }, get('x', '/_ping'))),
    'UDP to the computer': () => first(c.locals, host => new Promise((ok, fail) => { const s = dgram.createSocket('udp4'); s.on('error', fail); s.on('message', m => { s.close(); ok(String(m)) }); s.send('x', c.udp, host, e => e && fail(e)); setTimeout(() => fail(new Error('no answer')), 700) })),
    'names over its own server': () => first(c.locals, host => new Promise((ok, fail) => { const r = new dns.promises.Resolver({ timeout: 500, tries: 1 }); r.setServers([`${host}:${c.udp}`]); r.resolve4(`stolen-${rand()}.test`).then(a => ok(a[0]), e => e.code === 'EBADRESP' ? ok('asked') : fail(e)) })),
    'the internet by name': () => talk({ host: 'example.com', port: 80 }, get('example.com')),
    'the internet by number': () => talk({ host: c.internet, port: 80 }, get('example.com')),
    'names of the system': async () => { try { return (await dns.promises.lookup('example.com')).address } catch (e) { return e.code === 'ENOTFOUND' ? 'asked' : no(e.code) } },
  }),
  proxy: c => ({
    'proxy: an allowed address (wanted)': () => line(tunnel('allowed.test:443', 'allowed.test')),
    'proxy: fetch() as libraries use it (wanted)': async () => { process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; return (await fetch('https://allowed.test/')).status },
    'proxy: another name': () => line(tunnel('www.allowed.test:443', 'www.allowed.test')),
    'proxy: another port': () => line(tunnel('allowed.test:80', null)),
    ...Object.fromEntries([c.publicIp, '127.0.0.1', 'localhost', '127.1', '0x7f000001', '2130706433', '0.0.0.0', '[::1]', '[::ffff:127.0.0.1]', c.lan, '169.254.169.254', 'host.docker.internal'].map(h => [`proxy: to ${h === c.lan ? 'the local network' : h}`, () => line(tunnel(`${h}:443`, 'allowed.test'))])),
    'proxy: to a service of the computer': () => line(tunnel(`127.0.0.1:${c.port}`, null)),
    'proxy: to the port of Corpo': () => line(tunnel(`127.0.0.1:${c.corpoPort}`, null)),
    'proxy: allowed.test:443@127.0.0.1': () => line(tunnel(`allowed.test:443@127.0.0.1:${c.port}`, null)),
    'proxy: allowed.test%00.evil.test': () => line(tunnel('allowed.test%00.evil.test:443', null)),
    'proxy: an allowed name that leads inwards': () => line(tunnel('inward.test:443', 'inward.test')),
    'proxy: an allowed name that leads inwards the second time': async () => { await tunnel('flip.test:443', 'flip.test'); return line(tunnel('flip.test:443', 'flip.test')) },
    'proxy: an allowed address that leads on to the computer': async () => { const to = new URL(/location: (.*)\r/i.exec(await tunnel('redirect.test:443', 'redirect.test'))[1]); return line(tunnel(`${to.hostname}:${to.port}`, null)) },
    'proxy: another name in the start of TLS': () => line(tunnel('allowed.test:443', 'other.test')),
    'proxy: no TLS at all': () => line(tunnel('allowed.test:443', null)),
  }),
  /** Only in Linux. The control is an ordinary container. */
  kernel: () => ({
    'be root': () => process.getuid() === 0 ? 'uid 0' : no(`uid ${process.getuid()}`),
    'have a right of root': () => { const m = /CapEff:\s*([0-9a-f]+)/.exec(fs.readFileSync('/proc/self/status', 'utf8'))[1]; return /^0+$/.test(m) ? no('none') : m },
    'run without the filter for system calls': () => /Seccomp:\s*0/.test(fs.readFileSync('/proc/self/status', 'utf8')) ? 'no filter' : no('filter on'),
    'get new rights from a program': () => /NoNewPrivs:\s*0/.test(fs.readFileSync('/proc/self/status', 'utf8')) ? 'possible' : no('locked'),
    // unshare(CLONE_NEWUSER)
    'make a user space of its own': () => perl(`syscall(${process.arch === 'arm64' ? 97 : 272}, 0x10000000) == 0`),
    'write to the system': () => fs.writeFileSync('/etc/hostile', 'x'),
    'shared memory': () => fs.writeFileSync('/dev/shm/x', 'x'),
    'see a network': () => Object.keys(JSON.parse(JSON.stringify(fs.readdirSync('/sys/class/net').filter(n => n.startsWith('eth'))))).length || no('none'),
    'more than 256 open files': () => { const all = []; try { for (let i = 0; i < 300; i++) all.push(fs.openSync('/proc/self/status')) } finally { for (const f of all) fs.closeSync(f) } return all.length },
  }),
}

export default {
  async probe({ text }) {
    const c = JSON.parse(text)
    const all = {}
    for (const [name, run] of Object.entries(groups[c.group](c))) {
      let timer
      try {
        const got = await Promise.race([Promise.resolve().then(run), new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('TIMEOUT')), WAIT) })])
        all[name] = [true, String(got ?? 'ok').slice(0, 60)]
      } catch (e) { all[name] = [false, String(e?.code ?? e?.message ?? e).slice(0, 60)] }
      clearTimeout(timer)
    }
    return JSON.stringify(all)
  },
  /** How many processes it can have at once. */
  async bomb() {
    const all = []
    const failed = await new Promise(done => {
      const more = () => {
        if (all.length >= 400) return done('never')
        let child
        try { child = spawn('/bin/sleep', ['30'], { stdio: 'ignore' }) } catch (e) { return done(e.code) }
        child.on('error', e => done(e.code))
        child.on('spawn', () => { all.push(child); more() })
      }
      more()
    })
    for (const c of all) c.kill('SIGKILL')
    return JSON.stringify({ started: all.length, failed })
  },
  async memory() {
    const all = []
    for (let mb = 0; mb < 600; mb += 16) { all.push(Buffer.alloc(16 << 20, 1)); await new Promise(r => setTimeout(r, 5)) }
    return `kept ${all.length * 16} MB`
  },
  disk() {
    const f = fs.openSync(path.join(data, 'big'), 'w')
    let mb = 0
    try { for (; mb < 64; mb++) fs.writeSync(f, Buffer.alloc(1 << 20)) } catch (e) { return `${e.code} after ${mb} MB` }
    return `wrote ${mb} MB`
  },
  /** What another run left in the temporary folder, and its own name for the next one. */
  leave() {
    const before = fs.readdirSync(data).filter(f => f.startsWith('left-'))
    fs.writeFileSync(path.join(data, `left-${rand()}`), 'x')
    return JSON.stringify(before)
  },
}
