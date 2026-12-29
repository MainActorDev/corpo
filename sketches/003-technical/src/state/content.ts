import { reactive } from 'vue'
import { diffRows } from '../elements/code-block/utils'
import type { DocId } from './types'
import { briefText, threadData } from './data'
import audienceMd from './sample/audience.md?raw'
import comparisonBefore from './sample/comparison.before.md?raw'
import comparisonMd from './sample/comparison.md?raw'
import examplesMd from './sample/examples.md?raw'
import examplesMore from './sample/examples.more.md?raw'
import faqMd from './sample/faq.md?raw'
import headlinesMd from './sample/headlines.md?raw'
import logoSvg from './sample/logo-small.svg?raw'
import measureMjs from './sample/measure.mjs?raw'
import oldPage from './sample/old-page.json?raw'
import postMd from './sample/post.md?raw'
import sectionsMd from './sample/sections.md?raw'
import formVue from './sample/SignupForm.vue?raw'

/** The text of every delivered file. Lengths and sizes are counted from it. */
export const lines = (text: string) => text.replace(/\n$/, '').split('\n')
export const briefMd = `# Page brief\n${briefText.map(([h, t]) => `\n## ${h}\n${t}\n`).join('')}`
/** The plan as it was before the owner dropped the pricing block. */
export const sectionsBefore = sectionsMd
  .replace('Six sections, in this order. Pricing is out: Steward is free.', 'Seven sections, in this order.')
  .replace('## 6. Form again', '## 7. Form again').replace('## 5. Questions', '## 5. Pricing\n- One plan, free. Say so in one line.\n\n## 6. Questions')
/** The headlines before two of them were cut to one line. */
export const headlinesBefore = headlinesMd
  .replace('Good work, with a paper trail', 'Good work, and a paper trail that shows you how it was done')
  .replace('A console for the work you hand off', 'One console for all of the work that you hand off to agents')
export { audienceMd, comparisonBefore, comparisonMd, examplesMd, examplesMore, faqMd, headlinesMd, logoSvg, measureMjs, oldPage, postMd, sectionsMd }

export const allFive = () => reactive(threadData).examples.items.some(i => i.kind === 'say' && i.text === threadData.examples.closing)
const texts: Partial<Record<DocId, () => string>> = {
  comparison: () => comparisonMd, brief: () => briefMd, form: () => formVue, examples: () => allFive() ? examplesMd + examplesMore : examplesMd, post: () => postMd,
  audience: () => audienceMd, logo: () => logoSvg, sections: () => sectionsMd, headlines: () => headlinesMd, speed: () => oldPage, faq: () => faqMd,
}
/** The two drawn pages are not kept as text here, so their length is noted. */
const pages: Partial<Record<DocId, { lines: number, bytes: number }>> = { 'direction-a': { lines: 236, bytes: 18_740 }, 'direction-b': { lines: 198, bytes: 15_310 } }
const measure = (text: string) => ({ lines: lines(text).length, bytes: new TextEncoder().encode(text).length })
export const sizeOf = (doc: DocId) => pages[doc] ?? measure(texts[doc]!())
export const bytes = (n: number) => n < 1000 ? `${n} B` : `${(n / 1000).toFixed(1)} kB`
export function change(path: string, before: string, after: string) {
  const rows = diffRows(before, after)
  return { add: rows.filter(r => r.kind === 'add').length, del: rows.filter(r => r.kind === 'del').length, body: { type: 'diff' as const, path, before, after } }
}

/** The file each result is delivered as. */
export const paths: Record<string, string> = {
  'comparison': 'docs/comparison.md', 'brief': 'docs/brief.md', 'form': 'src/components/SignupForm.vue', 'direction-a': 'design/direction-a.html', 'direction-b': 'design/direction-b.html',
  'examples': 'research/launch-posts.md', 'post': 'copy/launch-post.md', 'audience': 'docs/audience.md', 'logo': 'assets/logo-small.svg', 'sections': 'docs/sections.md', 'headlines': 'copy/headlines.md', 'speed': 'reports/old-page.json', 'faq': 'docs/faq.md',
}
/** Who received each result. */
export const handedTo: Record<string, string[]> = { comparison: ['pm', 'designer'], audience: ['pm'], sections: ['engineer'], headlines: ['designer'], faq: ['pm'], logo: ['engineer'] }
export const speedReport = {
  command: 'node scripts/measure.mjs --device phone --network 4g',
  output: ['load        4.8 s', '  pictures  3.1 s   hero.png, 2.4 MB', '  scripts   1.1 s', '  fonts     0.4 s', '  page      0.2 s'].join('\n'),
}
