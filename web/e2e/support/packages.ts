// Packages for a test: plugins as real folders and .zip files, chosen on the page or sent over the API.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import type { UploadPackageAnswer } from '../../../server/src/api-types.ts'
import { pluginFiles, writeFiles, type Files, type Maker } from '../../../server/test/support/plugins.ts'
import { packed } from '../../../server/test/support/zip.ts'

const REPO = fileURLToPath(new URL('../../../', import.meta.url))
/** A new empty place on the disk. */
const place = (name: string): string => join(mkdtempSync(join(tmpdir(), 'corpo-package-')), name)

export function pluginFolder(files: Files, name = 'my-plugin'): string {
  const dir = place(name)
  writeFiles(dir, files)
  return dir
}
/** A copy of a folder of this repository, to change it. */
export function copyOf(from: string): string {
  const dir = place(basename(from))
  cpSync(join(REPO, from), dir, { recursive: true })
  return dir
}
/** As the Finder does it on a Mac, or with zip elsewhere. */
export function systemZip(dir: string): string {
  const file = `${dir}.zip`
  if (process.platform === 'darwin') execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', dir, file])
  else execFileSync('zip', ['-qr', file, basename(dir)], { cwd: dirname(dir) })
  return file
}
export const zipOf = (made: Maker, name = `${made.id ?? 'sample'}.zip`) => ({ name, mimeType: 'application/x-zip-compressed', buffer: packed(pluginFiles(made)) })

export const chooseFolder = (page: Page, dir: string) => page.locator('[data-folder]').setInputFiles(dir)
export const chooseZip = (page: Page, file: string | { name: string, mimeType: string, buffer: Buffer }, timeout = 15_000) => page.locator('[data-zip]').setInputFiles(file, { timeout })

/** Another window of the owner sends it. */
export async function sendPackage(page: Page, made: Maker, fileName = `${made.id ?? 'sample'}.zip`): Promise<UploadPackageAnswer> {
  const { origin } = new URL(page.url())
  const res = await page.request.post(`/api/packages?requestId=test-${crypto.randomUUID()}&fileName=${encodeURIComponent(fileName)}`, { headers: { 'content-type': 'application/zip', origin }, data: packed(pluginFiles(made)) })
  expect(res.ok(), await res.text()).toBe(true)
  return await res.json() as UploadPackageAnswer
}
