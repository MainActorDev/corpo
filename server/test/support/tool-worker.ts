// The company as a process of its own, with tools of plugins. The test kills it.
import { openDocker } from '../../src/plugins/tools/docker.ts'
import { openCompany } from './company.ts'

const [dir = '', docker = '', zai = ''] = process.argv.slice(2)
const c = await openCompany({ dir, account: false, saveKeys: false, zai: { baseUrl: zai }, engine: { docker: openDocker(docker ? () => docker : undefined) } })
c.engine.start()
console.log('ready')
setInterval(() => {}, 1000)
