// The strict container: every option of it stands here and nowhere else. Measured with a hostile program, test/hostile-tools.test.ts.
import { readFileSync } from 'node:fs'

const MB = 1024 * 1024

/**
 * The images that Corpo starts, by checksum, so that a name that leads somewhere else one day changes nothing. A plugin cannot
 * bring one. bytes: what the download takes, by the kind of processor.
 */
export const IMAGES = {
  node: { name: 'node:24.12.0-bookworm-slim', ref: 'node@sha256:7326fb2dbdce998edd72140946851be64ef4a643e8715e138ca467e8e9d92c99', bytes: { arm64: 78_950_773, x64: 79_056_177 } as Record<string, number> },
} as const

export const LIMITS = {
  /** Of one call, and of the start. */
  callMs: 60_000, startMs: 60_000,
  /** What an agent gets of one answer. */
  result: 64 * 1024,
  /** One line, and everything that the program writes during one call. More ends the container. */
  line: MB, output: 4 * MB,
  /** For a whole run, and how often one plugin may start in it. */
  calls: 200, starts: 3,
  /** At once, in this Corpo. */
  containers: 4,
  /**
   * Starts in a row, for all runs together. Docker Desktop needs about 200 MB for each start and gives it back only a minute later. With
   * dozens in a few minutes its machine ran out of memory, and other containers of the owner were killed.
   */
  pace: { starts: 6, ms: 60_000 },
  /** Of the proxy: open at once, and bytes in both directions for one call. */
  connections: 20, traffic: 20 * MB,
  /** The end of what the program writes for its maker. */
  log: 8 * 1024,
} as const

/** On every container of Corpo. Its value stands for the data folder, so that two Corpos never touch each other's. */
export const LABEL = 'io.github.mainactordev.corpo.tools'
const ROOT = '/plugin'
const DATA = '/data'
/** Inside the container only. */
const PROXY = 'http://127.0.0.1:3128'

/** Runs in front of the program when it has allowed addresses. It is given as text, so that only the plugin is mounted. */
export const INSIDE = readFileSync(new URL('./inside.js', import.meta.url), 'utf8')

/** One field of a list with commas, as Docker reads it. */
const field = (text: string): string => `"${text.replaceAll('"', '""')}"`

export interface Box { name: string; /** The value of the label. */ owner: string; /** The folder with the files of the plugin. */ folder: string; /** In it, such as server/main.js. */ script: string; hasProxy: boolean }

/** For "docker", without a shell. Only the script is from the plugin, and it stands behind the image, where Docker reads no options. */
export const runArgs = ({ name, owner, folder, script, hasProxy }: Box): string[] => [
  'run', '--rm', '--interactive', '--init', '--pull', 'never', '--name', name, '--label', `${LABEL}=${owner}`,
  '--network', 'none', '--ipc', 'none', '--read-only', '--cap-drop', 'ALL',
  // Docker Desktop runs without the filter for system calls until it is named.
  '--security-opt', 'no-new-privileges', '--security-opt', 'seccomp=builtin', '--user', '65534:65534',
  '--memory', '256m', '--memory-swap', '256m', '--cpus', '1', '--pids-limit', '64', '--ulimit', 'nofile=256:256', '--log-driver', 'none',
  '--tmpfs', `${DATA}:rw,noexec,nosuid,nodev,size=16m,mode=0700,uid=65534,gid=65534`,
  '--mount', `type=bind,${field(`src=${folder}`)},dst=${ROOT},readonly`, '--workdir', ROOT, '--hostname', 'plugin',
  '--env', `HOME=${DATA}`, '--env', `TMPDIR=${DATA}`, '--env', `PLUGIN_ROOT=${ROOT}`, '--env', `PLUGIN_DATA=${DATA}`,
  // Docker copies the proxy of its own settings into each container, with a password if there is one. An empty value stops that.
  ...['HTTP_PROXY', 'HTTPS_PROXY', 'FTP_PROXY', 'ALL_PROXY', 'NO_PROXY'].flatMap(k => [k, k.toLowerCase()]).flatMap(k => ['--env', `${k}=${hasProxy && k.toUpperCase() === 'HTTPS_PROXY' ? PROXY : ''}`]),
  ...(hasProxy ? ['--env', 'NODE_USE_ENV_PROXY=1'] : []),
  '--entrypoint', 'node', IMAGES.node.ref,
  ...(hasProxy ? ['--input-type=module', '--eval', INSIDE] : []), `${ROOT}/${script}`,
]
