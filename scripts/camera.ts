// pnpm camera starts the page camera for the data folder in use, pnpm camera:stop stops it. Corpo itself never starts a
// container. Needs Docker. The camera gets two folders and nothing else: no network, no other data, no rights.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataPaths } from '../server/src/config.ts'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const IMAGE = process.env.CORPO_CAMERA_IMAGE || 'corpo-camera'
const { dataDir } = dataPaths(process.env)
const folder = (name: string) => {
  const path = join(dataDir, 'camera', name)
  mkdirSync(path, { recursive: true })
  return realpathSync(path)
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}
if (spawnSync('docker', ['version'], { stdio: 'ignore' }).status !== 0) fail('Docker does not answer. Start it, then run this command again.')

const [pages, pictures] = [folder('in'), folder('out')]
/** One camera for each data folder. */
const name = `corpo-camera-${createHash('sha256').update(pages).digest('hex').slice(0, 10)}`
const isThere = () => execFileSync('docker', ['ps', '-aq', '--filter', `name=^${name}$`], { encoding: 'utf8' }).trim() !== ''
const remove = () => { if (isThere()) execFileSync('docker', ['rm', '-f', name], { stdio: 'ignore' }) }

if (process.argv[2] === 'stop') {
  const was = isThere()
  remove()
  console.log(was ? 'The page camera is stopped.' : 'The page camera did not run.')
} else {
  if (spawnSync('docker', ['build', '-t', IMAGE, '-f', 'camera/Dockerfile', '.'], { cwd: ROOT, stdio: 'inherit' }).status !== 0) fail('The page camera could not be built.')
  remove()
  // The user of the folders, so that the camera can write there and nowhere else.
  const user = process.getuid && process.getuid() !== 0 ? ['--user', `${process.getuid()}:${process.getgid!()}`] : []
  const started = spawnSync('docker', [
    'run', '-d', '--name', name, '--init', '--restart', 'unless-stopped', ...user,
    '--network', 'none', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--security-opt', `seccomp=${join(ROOT, 'camera/seccomp.json')}`,
    '--memory', '1g', '--memory-swap', '1g', '--pids-limit', '256', '--cpus', '2', '--tmpfs', '/tmp:size=256m', '-e', 'HOME=/tmp',
    ...(process.env.CAMERA_NO_SANDBOX === '1' ? ['-e', 'CAMERA_NO_SANDBOX=1'] : []),
    '-v', `${pages}:/camera/in:ro`, '-v', `${pictures}:/camera/out`, IMAGE,
  ], { stdio: ['ignore', 'ignore', 'inherit'] })
  if (started.status !== 0) fail('The page camera did not start.')
  console.log('The page camera runs. Stop it with: pnpm camera:stop')
}
