// Fails when a tracked file holds something that looks like a key, a personal path, or a word from .leak-words.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const rules: [string, RegExp][] = [
  ['key', /(?<![A-Za-z0-9-])(sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|tvly-[A-Za-z0-9-]{16,}|AKIA[0-9A-Z]{16})/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['personal path', /\/(Users|home)\/(?!node\b|runner\b)[A-Za-z][\w.-]*\//],
]
if (existsSync('.leak-words')) {
  const words = readFileSync('.leak-words', 'utf8').split('\n').map(w => w.trim()).filter(Boolean)
  if (words.length) rules.push(['private word', new RegExp(words.map(escape).join('|'), 'i')])
}

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean)
let found = 0
for (const file of files) {
  if (!existsSync(file)) continue
  const body = readFileSync(file)
  if (body.subarray(0, 8000).includes(0)) continue
  body.toString('utf8').split('\n').forEach((line, i) => {
    // The match itself is not printed: this output ends up in public logs.
    for (const [name, rule] of rules) if (rule.test(line)) { found++; console.error(`${file}:${i + 1} ${name}`) }
  })
}
console.log(found ? `${found} possible leaks` : `${files.length} files, no leaks found`)
process.exit(found ? 1 : 0)
