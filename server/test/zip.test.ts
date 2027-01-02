// Reading a plugin from a .zip file: that it gives what the folder gives, and every way in which a file can be wrong.
import { execFileSync } from 'node:child_process'
import { readFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { constants, deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { checksumOf, KEY, LIMITS, PluginProblem, readFolder } from '../src/plugins/folder.ts'
import { readPlugin } from '../src/plugins/manifest.ts'
import { MAX_ENTRIES, readZip } from '../src/plugins/zip.ts'
import { pluginFiles, writeFiles } from './support/plugins.ts'
import { tempDir } from './support/setup.ts'
import { endRecord, packed, zipFile, type End, type Entry } from './support/zip.ts'

const problemOf = (fn: () => unknown): string => {
  try { fn() } catch (e) { expect(e).toBeInstanceOf(PluginProblem); return (e as Error).message }
  return 'nothing was refused'
}
const MAIN: Entry = { path: 'plugin.json', content: '{"some":"text, text, text, text"}' }
const said = (entries: Entry[], end?: End) => problemOf(() => readZip(zipFile([MAIN, ...entries], end)))
const paths = (zip: Buffer) => readZip(zip).map(f => f.path)
const entriesOf = (files: Record<string, string | Buffer>, folder = ''): Entry[] => Object.entries(files).map(([path, content]) => ({ path: folder + path, content }))

const LINK = 'This is a link. A plugin holds only real files and folders.'
const NAME = 'A name may have only the letters a to z, digits, dots, dashes and underscores, and no dot at the end.'
const SIZE = 'Its real size is not the one that the .zip file says.'
const PLACE = 'It is not where the list of files says.'
const TOP = 'plugin.json: It must be at the top of the .zip file, or of the only folder in it.'
const INSIDE = 'The file must stay in the folder of the plugin.'
const ZIP64 = 'It is in the large format ZIP64, which a plugin does not need.'
const LIST = 'The .zip file: Its list of files is damaged.'
const NOT_THERE = 'The .zip file: Its list of files is not where it says.'
const NO_ZIP = 'The .zip file: This is not a .zip file, or a part of it is missing.'

describe('a good .zip file', () => {
  const files = pluginFiles({ files: { 'skills/sample-skill/big.md': 'words '.repeat(5000), 'empty.txt': '' } })
  const folder = () => { const dir = tempDir(); writeFiles(join(dir, 'sample'), files); return dir }
  const isMac = process.platform === 'darwin'

  it('gives the same files and the same checksum as the folder, whoever packed it', () => {
    const dir = folder()
    const real = readFolder(join(dir, 'sample'))
    const run = (program: string, args: string[], cwd = dir) => { execFileSync(program, args, { cwd }); return readFileSync(join(dir, args.find(a => a.endsWith('.zip'))!.split('/').at(-1)!)) }
    const zips: [string, Buffer][] = [
      ['zip, with the folder', run('zip', ['-qr', 'a.zip', 'sample'])], ['zip, without it', run('zip', ['-qr', '../b.zip', '.'], join(dir, 'sample'))], ['zip without making it smaller', run('zip', ['-qr0', 'c.zip', 'sample'])],
      ['the browser', packed(files, 'sample/')], ['the browser, without the folder', packed(files)],
    ]
    if (isMac) {
      zips.push(['ditto', run('ditto', ['-c', '-k', '--keepParent', 'sample', 'd.zip'])])
      // As the Finder does it, with what it adds for a file that has a note.
      execFileSync('xattr', ['-w', 'com.example.note', '1', join(dir, 'sample/plugin.json')])
      const finder = run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', 'sample', 'e.zip'])
      expect(finder.includes('__MACOSX/sample/._plugin.json')).toBe(true)
      zips.push(['the Finder', finder])
    }
    for (const [who, zip] of zips) {
      expect(readZip(zip), who).toEqual(real)
      expect(checksumOf(readZip(zip)), who).toBe(checksumOf(real))
    }
    expect(readPlugin(readZip(packed(files)), [])).toEqual(readPlugin(real, []))
  })

  it('can have what systems add, which is left out and not counted', () => {
    const added = ['__MACOSX/', '__MACOSX/._x', '__MACOSX/a b/\u00e9', '.DS_Store', 'skills/.DS_Store', '._plugin.json', 'skills/._a.md', 'Thumbs.db', 'skills/desktop.ini']
    const extra = added.map((path): Entry => ({ path, content: path.endsWith('/') ? '' : Buffer.alloc(LIMITS.file + 1) }))
    expect(paths(zipFile([MAIN, ...extra]))).toEqual(['plugin.json'])
    const many = (n: number, folder: string) => Array.from({ length: n }, (_, i): Entry => ({ path: `${folder}/${i}` }))
    expect(paths(zipFile([MAIN, ...many(199, 'a'), ...many(300, '__MACOSX')]))).toHaveLength(200)
    expect(paths(zipFile([MAIN, ...many(MAX_ENTRIES - 1, '__MACOSX')]))).toEqual(['plugin.json'])
    expect(said(many(MAX_ENTRIES, '__MACOSX'))).toBe('The .zip file: It has 2001 entries and may have 2000.')
    for (const path of ['.env', '.git/config', '._a/b.txt', 'a/.x_']) expect(said([{ path }])).toMatch(/: Hidden files cannot be in a plugin\.$/)
  })

  it('may have one folder around everything, and only one', () => {
    const inside = (folder: string, more: Entry[] = []) => zipFile([...entriesOf({ 'plugin.json': '{}', 'a/b.txt': 'x' }, folder), ...more])
    expect(paths(inside('sample/'))).toEqual(['a/b.txt', 'plugin.json'])
    // Its name is not a part of the plugin.
    expect(paths(inside('My plugin (1)/', [{ path: 'My plugin (1)/' }, { path: '__MACOSX/x' }, { path: '.DS_Store' }]))).toEqual(['a/b.txt', 'plugin.json'])
    for (const zip of [inside('one/two/'), inside('one/', [{ path: 'readme.md' }]), inside('one/', [{ path: 'two/' }]), zipFile([]), zipFile([{ path: 'readme.md' }]), zipFile([{ path: 'plugin.json/' }]), zipFile([{ path: 'Plugin.json' }])]) expect(problemOf(() => readZip(zip))).toBe(TOP)
    // With plugin.json at the top a folder stays what it is.
    expect(paths(zipFile([MAIN, { path: 'one/plugin.json' }]))).toEqual(['one/plugin.json', 'plugin.json'])
  })

  it('can have a comment, sizes only in its list, folders in any form, and a start that looks like an end', () => {
    expect(paths(zipFile([MAIN], { comment: Buffer.from('made by hand') }))).toEqual(['plugin.json'])
    expect(paths(zipFile([MAIN], { comment: Buffer.alloc(0xffff) }))).toEqual(['plugin.json'])
    expect(paths(zipFile([MAIN, { path: 'a/', mode: 0o40755 }, { path: 'b/', method: 0 }, { path: 'a/c', mode: 0o100644 }]))).toEqual(['a/c', 'plugin.json'])
    expect(readZip(zipFile([MAIN, { path: 'a', method: 0, content: endRecord() }]))[0]!.content).toEqual(endRecord())
  })
})

describe('a .zip file is refused', () => {
  it('when its end is missing, doubled or not the end', () => {
    const good = zipFile([MAIN])
    for (const zip of [Buffer.alloc(0), Buffer.from('PK'), Buffer.from('no zip '.repeat(99)), good.subarray(0, -1), good.subarray(0, 40)]) expect(problemOf(() => readZip(zip))).toBe(NO_ZIP)
    expect(said([], { after: Buffer.from('x') })).toBe('The .zip file: There is something after its end.')
    expect(said([], { commentSize: 5 })).toBe(NO_ZIP)
    // The comment of the first end is a second end, and both fit.
    expect(said([], { comment: endRecord() })).toBe('The .zip file: It has more than one end, so programs can see different files in it.')
  })

  it('when its list is not where and what it says', () => {
    for (const end of [{ listAt: 0 }, { listSize: 1 }, { beforeEnd: Buffer.from('x') }]) expect(said([], end)).toBe(NOT_THERE)
    for (const end of [{ count: 0 }, { count: 2 }]) expect(said([], end)).toBe(LIST)
    expect(problemOf(() => readZip(Buffer.concat([Buffer.from('#!/bin/sh\n'), zipFile([MAIN])])))).toBe(NOT_THERE)
    for (const end of [{ disk: 1 }, { listDisk: 1 }, { here: 0 }]) expect(said([], end)).toBe('The .zip file: It is one part of several.')
    expect(said([{ path: 'a', disk: 1 }])).toBe('a: It is one part of several.')
  })

  it('when it is ZIP64', () => {
    const locator = Buffer.alloc(20)
    locator.writeUInt32LE(0x07064b50)
    for (const end of [{ beforeEnd: locator }, { count: 0xffff }, { listSize: 0xffffffff }, { listAt: 0xffffffff }]) expect(said([], end)).toBe(`The .zip file: ${ZIP64}`)
    for (const e of [{ packed: 0xffffffff }, { size: 0xffffffff }, { at: 0xffffffff }, { extra: Buffer.from([9, 0, 1, 0, 0, 1, 0, 0, 0]) }]) expect(said([{ path: 'a', ...e }])).toBe(`a: ${ZIP64}`)
    expect(said([{ path: 'a', extra: Buffer.from([9, 0, 1, 0, 1, 7, 0, 200, 0]) }])).toBe('nothing was refused')
  })

  it('when it is locked, or packed in another way', () => {
    for (const flags of [1, 0x40, 0x2000]) expect(said([{ path: 'a', flags }])).toBe('a: It is locked with a password.')
    for (const method of [1, 9, 12, 14, 93, 99]) expect(said([{ path: 'a', method }])).toBe('a: It is packed in a way that Corpo does not read. Use the normal way of .zip files.')
    for (const local of [{ method: 0 }, { flags: 1 }]) expect(said([{ path: 'a', local }])).toBe('a: It is packed in another way than the list of files says.')
  })

  it('when an entry has another name at its own place', () => {
    for (const path of ['b', 'A', 'ab', '', '../a']) expect(said([{ path: 'a', local: { path } }])).toBe('a: It has another name in the list of files than at its own place.')
  })

  it('when entries share bytes or lie outside', () => {
    const shared = 'It shares a part of the .zip file with another file.'
    // Two names for one place. Both headers say "a", so only the place of the second one is wrong.
    expect(said([{ path: 'a', content: 'x' }, { path: 'b', at: 0 }])).toBe('b: It has another name in the list of files than at its own place.')
    // The data of "a" is a whole entry "b", and the list names both.
    const inner = zipFile([{ path: 'b', content: 'hidden', method: 0 }]).subarray(0, 30 + 1 + 6)
    const start = zipFile([MAIN]).indexOf(Buffer.from('PK\x01\x02'))
    expect(said([{ path: 'a', content: inner, method: 0 }, { path: 'b', content: 'hidden', method: 0, at: start + 31 }])).toBe(`b: ${shared}`)
    for (const e of [{ at: 5 }, { at: 1_000_000 }, { at: 0xfffffffe }, { packed: 1_000_000 }, { local: { mark: 0 } }]) expect(said([{ path: 'a', ...e }])).toBe(`a: ${PLACE}`)
  })

  it('when a content is not what the list says', () => {
    const content = 'text '.repeat(100)
    expect(said([{ path: 'a', content, crc: 1 }])).toBe('a: It is damaged: its check number is wrong.')
    expect(said([{ path: 'a', content, crc: 1, method: 0 }])).toBe('a: It is damaged: its check number is wrong.')
    for (const e of [{ size: 499 }, { size: 501 }, { size: 0 }, { method: 0, size: 499 }, { method: 0, size: 501 }, { data: Buffer.concat([deflateRawSync(Buffer.from(content)), Buffer.from('more')]) }]) expect(said([{ path: 'a', content, ...e }])).toBe(`a: ${SIZE}`)
    for (const data of [Buffer.from('this was never packed'), deflateRawSync(Buffer.from(content)).subarray(0, -2), Buffer.alloc(0)]) expect(said([{ path: 'a', content, data }])).toBe('a: It is damaged and cannot be unpacked.')
    expect(said([{ path: 'a/', content: 'x' }])).toBe('a/: This is a folder with a content.')
  })

  it('when it has a path twice, or two that are one on some systems', () => {
    expect(said([{ path: 'a' }, { path: 'a' }])).toBe('a: It is in the .zip file twice.')
    expect(said([{ path: 'a/' }, { path: 'a/' }])).toBe('a/: It is in the .zip file twice.')
    expect(said([{ path: 'a/b.js' }, { path: 'A/b.js' }])).toBe('A/b.js: Its name differs from a/b.js only in capitals.')
    expect(said([{ path: 'a/b' }, { path: 'A/c' }])).toBe('A: Its name differs from a only in capitals.')
    for (const list of [['a', 'a/b'], ['a/b', 'a'], ['a', 'a/']]) expect(said(list.map(path => ({ path })))).toBe('a: It is a file and a folder at the same time.')
  })

  it('when it has a link or something that is no file', () => {
    expect(said([{ path: 'a', content: 'plugin.json', mode: 0o120777 }])).toBe(`a: ${LINK}`)
    expect(said([{ path: 'a/', mode: 0o120777 }])).toBe(`a/: ${LINK}`)
    for (const mode of [0o010644, 0o020644, 0o060644, 0o140644, 0o040755, 0o170000]) expect(said([{ path: 'a', mode }])).toBe('a: This is not a normal file.')
    expect(said([{ path: 'a/', mode: 0o100644 }])).toBe('a/: This is not a normal file.')
    // A real one, made by a real program.
    const dir = tempDir()
    writeFiles(join(dir, 'sample'), pluginFiles())
    symlinkSync('plugin.json', join(dir, 'sample/x.json'))
    execFileSync('zip', ['-qry', 'a.zip', 'sample'], { cwd: dir })
    expect(problemOf(() => readZip(readFileSync(join(dir, 'a.zip'))))).toBe(`sample/x.json: ${LINK}`)
  })

  it.each([
    ['../a', INSIDE], ['a/../../b', INSIDE], ['a/..', INSIDE], ['/etc/passwd', INSIDE], ['C:/a', INSIDE], ['c:a', INSIDE], ['__MACOSX/../a', INSIDE], ['a\\b', 'Use / between the parts of a path.'], ['..\\a', 'Use / between the parts of a path.'],
    ['a//b', 'A part of the path is empty.'], ['a//', 'A part of the path is empty.'], ['./a', 'A part of the path is empty.'], ['', 'A part of the path is empty.'],
    // From here on they are the words for a folder.
    ['.hidden', 'Hidden files cannot be in a plugin.'], ['a b', NAME], ['a+b.js', NAME], ['a.', NAME], ['a b/c', NAME, 'a b'], ['a\nb', NAME, 'a?b'], ['caf\u00e9', NAME, 'caf?'], ['aux.js', 'Windows keeps this name for itself.'], ['a'.repeat(201), 'A path may have 200 characters.', 'a'.repeat(200)],
    [`${KEY}/page/index.html`, 'A page may have only files of the kinds js, css, png, jpg, webp, svg and woff2.'],
  ])('when it has the path %j', (path, why, where = path) => {
    expect(said([{ path }])).toBe(`${where}: ${why}`)
  })

  it('when it has more than the limits, and it may have exactly the limits', () => {
    const big = (n: number) => Buffer.alloc(n, 'x')
    expect(readZip(zipFile([MAIN, { path: 'a', content: big(LIMITS.file) }]))).toHaveLength(2)
    expect(said([{ path: 'a', content: big(LIMITS.file + 1) }])).toBe('a: A file may have 1 MB.')
    const five = (last: number) => [1, 2, 3, 4, 5].map((n): Entry => ({ path: `b${n}`, content: big(n === 5 ? last : LIMITS.file) }))
    const rest = LIMITS.file - MAIN.content!.length
    expect(said(five(rest))).toBe('nothing was refused')
    expect(said(five(rest + 1))).toBe('b5: With this file the plugin is larger than 5 MB.')
    const files = (n: number) => Array.from({ length: n }, (_, i): Entry => ({ path: `m/${i}` }))
    expect(said(files(199))).toBe('nothing was refused')
    expect(said(files(200))).toBe('m/199: This is one file too many. A plugin may have 200.')
    // The plugin itself is the first folder, as for a real one. They count with and without an entry of their own.
    for (const end of ['/', '/x']) {
      const folders = (n: number) => Array.from({ length: n }, (_, i): Entry => ({ path: `d${i}${end}` }))
      expect(said(folders(199))).toBe('nothing was refused')
      expect(said(folders(200))).toBe('d199: A plugin may have 200 folders.')
    }
  })
})

it('a bomb of 1 GB costs neither time nor memory', () => {
  // 1,024 times the same megabyte of zeros, each part complete in itself, and then an empty last part.
  const part = deflateRawSync(Buffer.alloc(1024 * 1024), { finishFlush: constants.Z_FULL_FLUSH })
  const data = Buffer.concat([...Array<Buffer>(1024).fill(part), Buffer.from([3, 0])])
  expect(data.length).toBeLessThan(2_000_000)
  const GB = 1024 ** 3
  const zips = [{ size: GB }, { size: LIMITS.file }, { size: 10 }, { size: 0 }].map(e => zipFile([MAIN, { path: 'a', data, ...e }]))
  const folder = zipFile([MAIN, { path: 'a/', data, size: 0 }])
  const before = process.resourceUsage().maxRSS
  const start = performance.now()
  expect(zips.map(zip => problemOf(() => readZip(zip)))).toEqual(['a: A file may have 1 MB.', `a: ${SIZE}`, `a: ${SIZE}`, `a: ${SIZE}`])
  expect(problemOf(() => readZip(folder))).toBe(`a/: ${SIZE}`)
  expect(performance.now() - start).toBeLessThan(1000)
  // In KB, the most that this process ever had.
  expect(process.resourceUsage().maxRSS - before).toBeLessThan(50_000)
})

it('2,000 random changes of a good file give files or a reason, and nothing else', () => {
  let seed = 20270102
  const random = (below: number) => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) % below
  }
  const good = zipFile([...entriesOf(pluginFiles({ files: { 'a/b.txt': 'words '.repeat(50) } })), { path: 'a/', mode: 0o40755 }], { comment: Buffer.from('a comment') })
  const list = good.indexOf(Buffer.from('PK\x01\x02'))
  const count = { files: 0, refused: 0 }
  const slowest = { ms: 0 }
  for (let i = 0; i < 2000; i++) {
    let zip = Buffer.from(good)
    for (let n = 1 + random(3); n > 0; n--) {
      // Most of them in the list, where a change matters most.
      const at = random(3) ? list + random(zip.length - list) : random(zip.length)
      const what = random(6)
      if (what === 0) zip[at] = random(256)
      else if (what === 1) zip[at]! ^= 1 << random(8)
      else if (what === 2 && at + 4 <= zip.length) zip.writeUInt32LE([0, 1, 0xffff, 0x7fffffff, 0xffffffff, zip.length][random(6)]!, at)
      else if (what === 3) zip = Buffer.concat([zip.subarray(0, at), zip.subarray(at + 1 + random(20))])
      else if (what === 4) zip = Buffer.concat([zip.subarray(0, at), zip.subarray(random(zip.length), random(zip.length)), zip.subarray(at)])
      else zip = Buffer.from(zip.subarray(0, Math.max(at, 1)))
      if (zip.length <= list) break
    }
    const start = performance.now()
    try {
      const files = readZip(zip)
      readPlugin(files, [])
      count.files++
      for (const f of files) expect(f.path).toMatch(/^[\w.-]+(\/[\w.-]+)*$/)
    } catch (e) {
      if (!(e instanceof PluginProblem)) throw new Error(`change ${i} gave another error`, { cause: e })
      count.refused++
    }
    slowest.ms = Math.max(slowest.ms, performance.now() - start)
  }
  expect(count.files + count.refused).toBe(2000)
  expect([count.files > 20, count.refused > 1000]).toEqual([true, true])
  expect(slowest.ms).toBeLessThan(1000)
})
