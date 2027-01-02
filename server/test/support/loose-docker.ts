// The real Docker with every lock of the container left out, as a control: an ordinary container, as many people start one.
import { spawn } from 'node:child_process'

const [docker = '', ...args] = process.argv.slice(2)
const LOCKS: Record<string, number> = { '--network': 2, '--ipc': 2, '--read-only': 1, '--cap-drop': 2, '--security-opt': 2, '--user': 2, '--memory': 2, '--memory-swap': 2, '--cpus': 2, '--pids-limit': 2, '--ulimit': 2, '--tmpfs': 2, '--log-driver': 2 }
const loose: string[] = []
for (let i = 0; i < args.length;) {
  const skip = args[0] === 'run' ? LOCKS[args[i]!] ?? 0 : 0
  if (skip) i += skip
  else loose.push(args[i++]!.replace(/,readonly$/, ''))
}
if (args[0] === 'run') loose.splice(1, 0, '--tmpfs', '/data:exec,mode=1777')
// The same ending as the real one, also when the guard kills this process.
const child = spawn(docker, loose, { stdio: 'inherit' })
child.on('close', code => process.exit(code ?? 137))
