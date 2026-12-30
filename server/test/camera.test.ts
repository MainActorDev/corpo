// What comes back from the camera is made by pages that nobody checked. The app takes only what is certainly a picture.
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { crc32, deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { pictureOf } from '../../camera/pages.ts'
import { folderCamera } from '../src/camera.ts'
import { isPng, plainPng } from '../src/png.ts'
import { heights, shot } from './support/camera.ts'
import { tempDir } from './support/setup.ts'

const REPORT = JSON.stringify({ ok: true, heights })
function folder() {
  const data = tempDir()
  const dir = join(data, 'camera')
  const out = join(dir, 'out')
  const camera = folderCamera(dir, { silentMs: 1000 }, () => clock.now)
  const clock = { now: 0 }
  const ask = () => camera.ask('job-1', () => Buffer.from('<h1>x</h1>'))
  /** A good answer, which a test then spoils. */
  const good = () => {
    ask()
    writeFileSync(join(out, 'job-1-laptop.png'), shot('laptop', 'a'))
    writeFileSync(join(out, 'job-1-phone.png'), shot('phone', 'a'))
    writeFileSync(join(out, 'job-1.json'), REPORT)
  }
  return { data, dir, out, camera, clock, ask, good }
}

describe('the folder of the camera', () => {
  it('gives the page in, takes the pictures out, and leaves nothing behind', () => {
    const f = folder()
    expect(f.ask()).toEqual({ state: 'working' })
    expect(readdirSync(join(f.dir, 'in'))).toEqual(['job-1.html'])
    f.good()
    expect(f.ask()).toEqual({ state: 'done', shots: [{ view: 'laptop', png: shot('laptop', 'a'), width: 1254, height: 1568 }, { view: 'phone', png: shot('phone', 'a'), width: 255, height: 1568 }] })
    f.camera.drop('job-1')
    expect([readdirSync(join(f.dir, 'in')), readdirSync(f.out)]).toEqual([[], []])
  })

  it('says that no camera runs only after a while without a new sign of life', () => {
    const f = folder()
    f.ask()
    // Left by a camera that is gone.
    writeFileSync(join(f.out, 'alive'), 'old')
    f.clock.now = 900
    expect(f.ask().state).toBe('working')
    f.clock.now = 2000
    expect(f.ask().state).toBe('off')
    writeFileSync(join(f.out, 'alive'), 'new')
    expect(f.ask().state).toBe('working')
    f.clock.now = 6 * 60_000
    writeFileSync(join(f.out, 'alive'), 'newer')
    expect(f.ask().state).toBe('slow')
  })

  it('forgets old jobs at the start, and does not make a job twice after a restart', () => {
    const f = folder()
    f.ask()
    const before = lstatSync(join(f.dir, 'in/job-1.html')).ino
    writeFileSync(join(f.out, 'other.json'), '{}')
    const again = folderCamera(f.dir)
    again.keepOnly(new Set(['job-1']))
    again.ask('job-1', () => Buffer.from('something else'))
    expect([lstatSync(join(f.dir, 'in/job-1.html')).ino, readdirSync(f.out)]).toEqual([before, []])
  })
})

describe('hostile output', () => {
  const secret = 'a secret file of the app'
  const PNG = 'job-1-laptop.png'
  it.each([
    ['a link to a file of the app', f => { writeFileSync(join(f.data, 'master.key'), secret); rmSync(join(f.out, PNG)); symlinkSync('../../master.key', join(f.out, PNG)) }],
    ['a link to a good picture', f => { renameSync(join(f.out, PNG), join(f.data, 'x.png')); symlinkSync('../../x.png', join(f.out, PNG)) }],
    ['a folder', f => { rmSync(join(f.out, PNG)); mkdirSync(join(f.out, PNG)) }],
    ['a pipe, which would never end', f => { rmSync(join(f.out, PNG)); execFileSync('mkfifo', [join(f.out, PNG)]) }],
    ['a huge file', f => writeFileSync(join(f.out, PNG), Buffer.concat([shot('laptop', 'a'), Buffer.alloc(13 * 1024 * 1024)]))],
    ['no picture at all', f => writeFileSync(join(f.out, PNG), '<script>alert(1)</script>'.repeat(10))],
    ['a picture with something behind it', f => writeFileSync(join(f.out, PNG), Buffer.concat([shot('laptop', 'a'), Buffer.from('<script>')]))],
    ['the wrong size', f => writeFileSync(join(f.out, PNG), plainPng(1440, 900, [1, 2, 3]))],
    ['a missing picture', f => rmSync(join(f.out, PNG))],
    ['a page taller than allowed', f => writeFileSync(join(f.out, 'job-1.json'), JSON.stringify({ ok: true, heights: { laptop: 99_999, phone: 2400 } }))],
    ['heights that are no numbers', f => writeFileSync(join(f.out, 'job-1.json'), '{"ok":true,"heights":{"laptop":"1800","phone":null}}')],
    ['a report without heights', f => writeFileSync(join(f.out, 'job-1.json'), '{"ok":true}')],
    ['a report that is only null', f => writeFileSync(join(f.out, 'job-1.json'), 'null')],
    ['a huge report', f => writeFileSync(join(f.out, 'job-1.json'), `${REPORT}${' '.repeat(5000)}`)],
    ['a report that is a link', f => { rmSync(join(f.out, 'job-1.json')); symlinkSync('../../master.key', join(f.out, 'job-1.json')) }],
    ['a folder "out" that leads somewhere else', f => { renameSync(f.out, join(f.data, 'elsewhere')); symlinkSync('../elsewhere', f.out) }],
  ] as [string, (f: ReturnType<typeof folder>) => void][])('%s is not used', (_name, spoil) => {
    const f = folder()
    f.good()
    spoil(f)
    expect(f.ask()).toEqual({ state: 'bad' })
  })

  it('cannot name another file: only the names of the app are read, and only they are removed', () => {
    const f = folder()
    writeFileSync(join(f.data, 'corpo.db'), secret)
    f.good()
    writeFileSync(join(f.out, 'job-1.json'), JSON.stringify({ ok: true, heights, name: '../../corpo.db', files: ['../../corpo.db'], id: '../../corpo' }))
    expect(f.ask().state).toBe('done')
    symlinkSync(f.data, join(f.out, 'job-9'))
    f.camera.drop('job-1')
    f.camera.keepOnly(new Set())
    expect(readFileSync(join(f.data, 'corpo.db'), 'utf8')).toBe(secret)
    expect(existsSync(join(f.out, 'job-9'))).toBe(false)
  })

  it('does not write or clean through a folder that is a link', () => {
    const f = folder()
    mkdirSync(join(f.data, 'files'))
    writeFileSync(join(f.data, 'files/keep'), secret)
    mkdirSync(f.dir, { recursive: true })
    symlinkSync('../files', join(f.dir, 'in'))
    expect(f.ask().state).toBe('bad')
    f.camera.keepOnly(new Set())
    expect(readdirSync(join(f.data, 'files'))).toEqual(['keep'])
  })
})

describe('a PNG', () => {
  const good = plainPng(20, 10, [1, 2, 3])
  it('is one when all of it is there', () => {
    expect(isPng(good, 20, 10)).toBe(true)
    expect([isPng(good, 10, 20), isPng(good.subarray(0, -1), 20, 10), isPng(good.subarray(0, 40), 20, 10), isPng(Buffer.alloc(0), 20, 10)]).toEqual([false, false, false, false])
    const changed = Buffer.from(good)
    changed[45]! ^= 1
    expect(isPng(changed, 20, 10)).toBe(false)
  })

  it('does not grow into something huge, and must fill its size', () => {
    const chunk = (type: string, data: Buffer) => {
      const body = Buffer.concat([Buffer.from(type), data])
      const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
      length.writeUInt32BE(data.length)
      sum.writeUInt32BE(crc32(body))
      return Buffer.concat([length, body, sum])
    }
    const holding = (raw: Buffer) => Buffer.concat([good.subarray(0, 33), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
    expect([isPng(holding(Buffer.alloc(10 * 61)), 20, 10), isPng(holding(Buffer.alloc(200_000_000)), 20, 10), isPng(holding(Buffer.alloc(5)), 20, 10)]).toEqual([true, false, false])
  })
})

it('has the size that the rules say', () => {
  expect([pictureOf('laptop', 100), pictureOf('laptop', 9999), pictureOf('phone', 1000), pictureOf('phone', 9999)].map(p => [p.pageHeight, p.width, p.height])).toEqual([[900, 1440, 900], [2400, 941, 1568], [1000, 390, 1000], [2400, 255, 1568]])
})
