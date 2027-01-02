// Uploads or installs one package through the real routes, and dies at the nth change of a row, while the transaction is still open.
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { CatalogueAnswer } from '../../src/api-types.ts'
import { yesTo } from './plugins.ts'
import { openSite, signedIn } from './web.ts'

const [dir = '', catalogue = '', zip = '', what = 'upload', nth = '0'] = process.argv.slice(2)
const site = await openSite({ dir, catalogue })
const b = await signedIn(site)
const found = async () => ((await b.get('/api/catalogue')).json() as CatalogueAnswer).plugins[0]
const body = what === 'install' ? { requestId: randomUUID(), ...yesTo((await found())!) } : undefined
let left = Number(nth)
const { store } = site.engine
const { run } = store
store.run = (...args) => {
  if (--left === 0) process.kill(process.pid, 'SIGKILL')
  return run.apply(store, args)
}
const res = body ? await b.post('/api/plugins/sample/install', body)
  : await b.send({ method: 'POST', url: `/api/packages?requestId=${randomUUID()}&fileName=a.zip`, payload: readFileSync(zip), headers: { 'content-type': 'application/zip' } })
console.log(`done ${res.statusCode}`)
await site.close()
process.exit(0)
