import type { Body, Step, ToolName } from './run'
import type { ThreadId } from './types'
import { audienceMd, briefMd, change, comparisonBefore, comparisonMd, examplesMd, examplesMore, faqMd, headlinesBefore, headlinesMd, lines, logoSvg, measureMjs, oldPage, postMd, sectionsBefore, sectionsMd, speedReport } from './content'

/**
 * What happened in every other run, second by second. A step shows when its time has come, and is running until its
 * own time is over, so a live run, a stop and a time limit all follow from the clock.
 */
type Raw = Omit<Step, 'id' | 'state'> & { state?: Step['state'] }
const s = (min: number, sec: number) => min * 60 + sec
const think = (at: number, took: number, arg: string, text: string): Raw => ({ at, took, kind: 'think', arg, text, out: 0, back: 0 })
const say = (at: number, arg: string): Raw => ({ at, took: 1, kind: 'say', arg, out: 0, back: 0 })
const tool = (at: number, took: number, name: ToolName, arg: string, out: number, back: number, more: Partial<Raw> = {}): Raw => ({ at, took, kind: 'tool', tool: name, arg, out, back, ...more })
const file = (at: number, path: string, code: string, out: number): Raw => tool(at, 0.01, 'read', path, out, Math.round(code.length / 3.6), { note: `${lines(code).length} lines`, body: { type: 'code', path, code } })
const fresh = (at: number, path: string, code: string, out: number, took = 0.012): Raw => tool(at, took, 'write', path, out, 38, { add: lines(code).length, del: 0, body: { type: 'code', path, code, fresh: true } })
const edit = (at: number, path: string, before: string, after: string, out: number): Raw => tool(at, 0.011, 'edit', path, out, 64, change(path, before, after))
type Hit = [title: string, url: string, used?: boolean]
const search = (at: number, took: number, arg: string, out: number, hits: Hit[]): Raw => tool(at, took, 'search', arg, out, 1240, { note: `${hits.length} results`, body: { type: 'results', items: hits.map(([title, url, used]) => ({ title, url, used: !!used })) } })
const page = (at: number, took: number, url: string, out: number, back: number, text: string[]): Raw => tool(at, took, 'open_page', url, out, back, { note: `${(back / 1000).toFixed(1)}k tokens`, body: { type: 'page', url, text } })
const drawn = (at: number, took: number, path: string, doc: 'direction-a' | 'direction-b', add: number, out: number): Raw => tool(at, took, 'write', path, out, 38, { add, del: 0, body: { type: 'picture', doc } })
const shot = (at: number, took: number, arg: string, doc: 'direction-a' | 'direction-b' | 'logo', out: number, sizes: number[]): Raw => tool(at, took, 'screenshot', arg, out, 1480, { note: `${sizes.length} pictures`, body: { type: 'shots', doc, sizes } })
const bash = (at: number, took: number, arg: string, out: number, back: number, note: string, output: string): Raw => tool(at, took, 'bash', arg, out, back, { exit: 0, note, body: { type: 'terminal', output } })
const tasks = (at: number, name: 'read_tasks' | 'write_tasks', arg: string, out: number, note: string, items: [string, string][]): Raw => tool(at, 0.04, name, arg, out, 220, { note, body: { type: 'tasks', items } as Body })

export const scripts: Partial<Record<ThreadId, Raw[]>> = {
  compare: [
    think(0, 11, 'Compare what a buyer can see, not every feature', 'A full feature list would be long and stale in a month. The page needs one difference that a reader can check: does the tool run agents, and does it show the work?'),
    search(11, 1.4, 'Mastra agent framework', 118, [['Mastra documentation', 'mastra.ai/docs', true], ['Agents overview', 'mastra.ai/docs/agents/overview', true], ['Mastra on GitHub', 'github.com/mastra-ai/mastra']]),
    page(29, 2.1, 'mastra.ai/docs', 96, 3900, ['A TypeScript framework for agents, workflows and tools.', 'Workflows can pause and wait for a person.', 'You bring your own place to run it and your own screen to watch it.']),
    search(62, 1.2, 'LangGraph overview', 104, [['LangGraph', 'langchain.com/langgraph', true], ['LangGraph concepts', 'docs.langchain.com'], ['LangGraph on GitHub', 'github.com/langchain-ai/langgraph']]),
    page(79, 1.8, 'langchain.com/langgraph', 92, 3400, ['A library that runs agents as a graph of steps with saved state.', 'A graph can stop before a step and go on after an answer.']),
    search(118, 1.1, 'Langfuse tracing', 99, [['Langfuse documentation', 'langfuse.com/docs', true], ['Tracing', 'langfuse.com/docs/tracing', true]]),
    page(134, 1.6, 'langfuse.com/docs', 88, 3100, ['Records what an application did with a model, and shows it as a trace.', 'It watches. It does not run the agents.']),
    think(170, 38, 'Two run agents, one only watches', 'Mastra and LangGraph run agents and leave the screen to you. Langfuse shows the work of agents that run somewhere else.\n\nSteward does both, so the pair is the difference to lead with.'),
    fresh(280, 'docs/comparison.md', comparisonBefore, 1420),
    think(314, 26, 'The table misses who asks first', 'Team leads worry about approval more than about tracing. One more column answers that, and it takes a single check for each tool.'),
    page(358, 2.3, 'mastra.ai/docs/workflows', 121, 2600, ['A step can suspend the workflow until someone answers.']),
    edit(421, 'docs/comparison.md', comparisonBefore, comparisonMd, 890),
    file(472, 'docs/comparison.md', comparisonMd, 74),
    think(484, 20, 'Keep it to one page', 'Four tools, three checks, three sources. Anything longer belongs in the docs.'),
  ],
  faq: [
    think(0, 9, 'Look for questions, not for praise', 'Forum threads and issue lists show what people ask before they try a tool. Reviews show what they think after.'),
    search(9, 1.3, 'agent runtime self host questions', 122, [['Running agents on your own server', 'forum.selfhosted.example/t/agents', true], ['What stops an agent?', 'forum.selfhosted.example/t/stop', true], ['Where do prompts go?', 'community.runtimes.example/q/214', true]]),
    page(27, 1.9, 'forum.selfhosted.example/t/agents', 86, 4200, ['"Can it send mail without me?" is the first reply, and the most liked one.', 'Setup time and cost come up lower in the thread.']),
    page(71, 1.7, 'forum.selfhosted.example/t/stop', 84, 3700, ['People want to know what is lost when the server restarts.']),
    search(128, 1.2, 'agent approval workflow', 97, [['Approve before it acts', 'community.runtimes.example/q/188', true], ['Limits for agents', 'community.runtimes.example/q/231']]),
    page(149, 2.2, 'community.runtimes.example/q/188', 90, 3300, ['Eleven of fourteen answers say: ask before anything leaves the building.']),
    page(201, 1.5, 'community.runtimes.example/q/214', 82, 2800, ['"Does my data stay here?" Asked in five different ways.']),
    think(244, 31, 'Six questions cover almost all of it', 'I count 61 questions. Six themes cover 54 of them. The first two are about safety, so they go first.'),
    fresh(338, 'docs/faq.md', faqMd, 1180),
    file(402, 'docs/faq.md', faqMd, 70),
    think(412, 19, 'Each answer fits on one line', 'If an answer needs a second line, the docs are the better place for it.'),
  ],
  speed: [
    think(0, 7, 'Measure like a visitor, three times', 'One load says little. Three loads on a phone size with a slow network, then the middle one.'),
    tool(7, 0.018, 'list', 'scripts', 88, 60, { note: '2 files', body: { type: 'terminal', output: 'measure.mjs\noptions.mjs' } }),
    file(12, 'scripts/measure.mjs', measureMjs, 71),
    bash(34, 14.2, speedReport.command, 164, 190, '5.0 s', speedReport.output.replace('4.8 s', '5.0 s').replace('3.1 s', '3.3 s')),
    bash(66, 13.7, speedReport.command, 92, 190, '4.8 s', speedReport.output),
    bash(98, 13.5, speedReport.command, 92, 190, '4.7 s', speedReport.output.replace('4.8 s', '4.7 s').replace('3.1 s', '3.0 s')),
    think(118, 28, 'One picture is most of the wait', 'hero.png is 2.4 MB and takes 3.1 of the 4.8 seconds. The scripts are the next thing, and far behind.'),
    fresh(204, 'reports/old-page.json', oldPage, 540),
    bash(262, 0.05, 'git commit -m "Add speed report for the old page"', 118, 74, '91be30d', `[main 91be30d] Add speed report for the old page\n 1 file changed, ${lines(oldPage).length} insertions(+)\n create mode 100644 reports/old-page.json`),
    think(280, 32, 'A goal the new page can be held to', '1.5 seconds on the same phone and network. That leaves room for one picture of the console, saved at the size it is shown.'),
  ],
  headlines: [
    file(0, 'docs/audience.md', audienceMd, 210),
    file(9, 'docs/sections.md', sectionsBefore, 70),
    think(16, 44, 'Say what it does, then why', 'The page speaks to team leads. They answer for what agents do, so the verb is "see" or "stop", not "automate".'),
    fresh(132, 'copy/headlines.md', headlinesBefore, 1360),
    think(196, 37, 'Two of them are too long for a phone', 'Numbers 4 and 8 run over three lines at 390 px. Shorter versions say the same.'),
    edit(301, 'copy/headlines.md', headlinesBefore, headlinesMd, 520),
    think(338, 42, 'Number 3 is the one to pick', 'It names both things a lead wants, and needs no second line to explain it.'),
  ],
  sections: [
    file(0, 'docs/audience.md', audienceMd, 190),
    think(12, 41, 'Put the proof near the top', 'Team leads cannot see what agents do. So the console comes second, right after the headline, before any explanation.'),
    tasks(74, 'read_tasks', 'landing', 92, '3 tasks', [['Find who the page is for', 'done'], ['Fix the logo at small sizes', 'done'], ['Plan the page sections', 'now']]),
    search(118, 1.3, 'landing page section order developer tool', 108, [['What goes above the fold', 'notes.pagecraft.example/fold', true], ['Forms: once or twice?', 'notes.pagecraft.example/forms', true]]),
    page(141, 1.8, 'notes.pagecraft.example/forms', 84, 2400, ['A form at the top and the same form at the end. Nothing in between.']),
    think(196, 52, 'One form, used twice', 'Readers who are sure join at the top. The others read on, and should not have to scroll back.'),
    fresh(338, 'docs/sections.md', sectionsBefore, 1240),
    file(401, 'docs/sections.md', sectionsBefore, 66),
    tasks(452, 'write_tasks', 'landing', 610, '4 added', [['Write ten headlines', 'added'], ['Build the signup form', 'added'], ['Design two directions', 'added'], ['Build the page', 'added']]),
    think(478, 80, 'Pricing may not be needed', 'I kept a pricing block because most pages have one. Steward is free, so the owner may want it gone.'),
  ],
  logo: [
    file(0, 'assets/logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke="currentColor">\n  <path d="M24 4 42 14v20L24 44 6 34V14z" stroke-width="3" />\n  <path d="M24 13 34 18.500v11L24 35l-10-5.500v-11z" stroke-width="2" />\n  <circle cx="24" cy="24" r="3.500" fill="currentColor" stroke="none" />\n</svg>\n', 180),
    shot(14, 1.9, 'assets/logo.svg', 'logo', 104, [64, 48, 24, 16]),
    think(48, 46, 'The inner line closes up under 24 px', 'At 24 px the inner shape is two pixels away from the outer one. Both turn grey, and that is the mud.\n\nA thicker outline and no inner line keep the shape.'),
    tool(171, 12.4, 'draw', 'assets/logo-small.png', 1640, 210, { note: 'saved', body: { type: 'picture', doc: 'logo' } }),
    tool(204, 5, 'screenshot', 'assets/logo-small.svg', 96, 88, { state: 'failed', exit: 1, note: 'file not found', cause: 'The drawing was saved as a .png, but the page asks for an .svg.', fixedBy: 'assets/logo-small.svg', body: { type: 'terminal', output: 'open assets/logo-small.svg\nError: no such file: assets/logo-small.svg' } }),
    think(214, 22, 'Write the shape by hand', 'It is one path and one dot. A drawn picture would blur at 16 px anyway.'),
    fresh(322, 'assets/logo-small.svg', logoSvg, 980),
    shot(371, 1.8, 'assets/logo-small.svg', 'logo', 92, [24, 16]),
    think(402, 58, 'Check it light on dark as well', 'White on black looks heavier than black on white. The outline still holds at 16 px on both.'),
    shot(498, 2.0, 'assets/logo-small.svg --dark', 'logo', 88, [24, 16]),
    say(560, 'The big logo stays as it is. Only the small one changes.'),
    think(590, 75, 'Say where the change starts', 'The Frontend Engineer needs one rule: from 24 px down, use the small file.'),
  ],
  audience: [
    think(0, 14, 'Count problems, not job titles', 'Titles differ in every company. The problem people describe is the same, so I group by that.'),
    search(14, 1.4, 'running ai agents at work problems', 116, [['What went wrong with our agents', 'community.runtimes.example/q/97', true], ['Agents at night', 'forum.selfhosted.example/t/night', true], ['Who approves this?', 'community.runtimes.example/q/120', true]]),
    page(33, 2.0, 'community.runtimes.example/q/97', 88, 4800, ['"I answer for it, and I have no idea what it did last night."']),
    page(84, 1.8, 'forum.selfhosted.example/t/night', 82, 4100, ['Most people here run agents alone, and read the logs in the morning.']),
    page(139, 2.1, 'community.runtimes.example/q/120', 85, 3900, ['Platform teams ask for one place to set limits.']),
    search(196, 1.2, 'small team lead agent oversight', 98, [['How we review agent work', 'teamnotes.example/review', true], ['Limits that worked', 'teamnotes.example/limits', true]]),
    page(217, 1.7, 'teamnotes.example/review', 80, 3600, ['Every lead in the thread keeps a list of what agents did by hand.']),
    think(268, 49, 'Three groups, one is clearly first', '50 posts in all. Team leads show up in 43 of them, solo builders in 29, platform teams in 21. Many posts fit more than one group.'),
    fresh(401, 'docs/audience.md', audienceMd, 860),
    file(462, 'docs/audience.md', audienceMd, 68),
    think(474, 68, 'Bars, not a pie', 'The groups overlap, so the shares do not add up to 100. Bars are honest about that.'),
  ],
  design: [
    file(0, 'docs/comparison.md', comparisonMd, 230),
    file(8, 'docs/sections.md', sectionsMd, 72),
    file(14, 'copy/headlines.md', headlinesMd, 70),
    think(20, 48, 'Two directions that really differ', 'One sells with the product: the console comes first and does the talking. The other sells with a story: one night of work, hour by hour.\n\nThey should not share a layout, or the choice is only about colour.'),
    drawn(146, 0.02, 'design/direction-a.html', 'direction-a', 221, 6900),
    shot(156, 2.4, 'design/direction-a.html', 'direction-a', 96, [1200, 390]),
    think(169, 19, 'The headline breaks badly on a phone', 'At 390 px the last word stands alone. A smaller size and a fixed width fix it.'),
    tool(213, 0.012, 'edit', 'design/direction-a.html', 640, 64, { add: 17, del: 2, body: { type: 'picture', doc: 'direction-a' } }),
    shot(219, 2.2, 'design/direction-a.html', 'direction-a', 90, [390]),
    think(231, 33, 'Direction B needs its own rhythm', 'Eight hours, eight columns, each one a little taller and a little lighter. The page wakes up with the reader.'),
    drawn(371, 0.02, 'design/direction-b.html', 'direction-b', 198, 6100),
    shot(382, 2.6, 'design/direction-b.html', 'direction-b', 94, [1200, 390]),
    think(402, 27, 'Compare both with the plan', 'The plan wants the console second. A has it there. B shows it later, and that is the price of the story.'),
    say(440, 'Both follow the plan. B moves the console down to make room for the story.'),
    shot(468, 3.1, 'design/*.html', 'direction-a', 98, [1200, 390]),
    think(489, 72, 'Suggest one, and say why', 'I would take A. Team leads want to see the console before they trust it, and that is what the comparison says too.'),
    think(561, 78, 'Read the feedback next to both pages', 'What the owner misses decides what stays. I mark it on both pages before I draw again.'),
    drawn(700, 0.02, 'design/direction-a2.html', 'direction-a', 214, 5900),
    drawn(790, 0.02, 'design/direction-b2.html', 'direction-b', 189, 5400),
    shot(860, 2.8, 'design/*2.html', 'direction-a', 96, [1200, 390]),
    think(890, 70, 'Check both against the brief', 'Both must still open with one line, one button and the console.'),
  ],
  examples: [
    think(0, 10, 'Look for posts that people passed on', 'A launch post is good when other people link to it. I look for that first, not for the nicest writing.'),
    search(10, 1.3, 'developer tool launch post', 118, [['Introducing Quarry', 'quarry.example/blog/launch', true], ['Hello, Tern', 'tern.example/hello', true], ['We built a queue', 'queueworks.example/post']]),
    page(28, 2.2, 'quarry.example/blog/launch', 88, 4400, ['Opens with a 20 second recording. The first sentence comes after it.']),
    page(76, 1.9, 'queueworks.example/post', 82, 3100, ['Long list of features. No reader is named.']),
    page(119, 2.0, 'tern.example/hello', 80, 3900, ['"10x faster builds" stands alone at the top. The rest explains how it was measured.']),
    search(178, 1.2, 'open source launch announcement', 96, [['Say hello to Pinpoint', 'pinpoint.example/launch', true], ['Release week', 'northlight.example/week']]),
    page(196, 20, 'northlight.example/week', 84, 120, []),
    page(229, 2.4, 'pinpoint.example/launch', 86, 4200, ['Starts with a failing test that everyone knows. The tool shows up in the third paragraph.']),
    think(281, 29, 'Three that work for different reasons', 'A demo, a number, a problem. I want two more that do something else, or there is nothing to choose from.'),
    fresh(368, 'research/launch-posts.md', examplesMd, 780),
    search(421, 1.5, 'agent runtime release notes', 102, [['Changelog', 'harbor.example/changelog'], ['Release notes', 'loomworks.example/notes']]),
    page(446, 1.6, 'harbor.example/changelog', 80, 2900, ['A list of fixes. Not a launch post.']),
    page(499, 15, 'loomworks.example/notes', 82, 120, []),
    think(530, 34, 'Release notes are the wrong place to look', 'They list changes for people who already use the tool. First posts are on the blog, so I search there.'),
    search(588, 14, 'first five minutes with, launch blog', 94, [['Your first five minutes with Skiff', 'skiff.example/blog/first', true], ['Meet Plumb', 'plumb.example/meet', true], ['One year of Tern', 'tern.example/year']]),
    page(618, 2.1, 'skiff.example/blog/first', 86, 3800, ['Setup is the story. A short demo first, then one command at a time.']),
    page(655, 2.0, 'plumb.example/meet', 82, 3300, ['A short demo, then a single request at the end: try it.']),
    tool(700, 0.012, 'edit', 'research/launch-posts.md', 460, 64, change('research/launch-posts.md', examplesMd, examplesMd + examplesMore)),
    think(708, 27, 'The last two share an opening', 'Both start with a short demo. That makes three of five, which says something.'),
  ],
  brief: [
    think(0, 12, 'Start from who the page is for', 'The page speaks to team leads. Every section should answer one of their questions, and the brief should say which.'),
    file(12, 'docs/comparison.md', comparisonMd, 240),
    file(20, 'docs/audience.md', audienceMd, 74),
    file(27, 'docs/sections.md', sectionsMd, 70),
    think(33, 41, 'One message, not three', 'Control, speed and price all compete for the first line. The comparison says control is what the others lack.'),
    search(98, 1.3, 'approval before agent acts', 112, [['Approve before it acts', 'community.runtimes.example/q/188', true], ['How we review agent work', 'teamnotes.example/review', true]]),
    page(116, 1.9, 'teamnotes.example/review', 84, 3600, ['Every lead in the thread keeps a list of what agents did by hand.']),
    file(165, 'docs/faq.md', faqMd, 78),
    say(182, 'The main message will be control: see what agents do, and stop them when you need to.'),
    think(196, 52, 'What the form may ask for', 'Only an email address. Each extra field needs a reason, and we have none yet.'),
    tasks(262, 'read_tasks', 'landing', 96, '13 tasks', [['Design two directions', 'waits for a pick'], ['Build the signup form', 'now'], ['Write the launch post', 'waits for this brief']]),
    think(276, 28, 'Six parts, one line each', 'Main message, reader, top of the page, how it works, trust, and what we ask for.'),
    fresh(305, 'docs/brief.md', briefMd, 1290, 135),
    file(446, 'docs/brief.md', briefMd, 72),
    think(452, 56, 'Check the length', 'One page, 13 lines of text. The part on trust could be longer, but the page itself will show it.'),
  ],
  post: [
    file(0, 'docs/brief.md', briefMd, 260),
    file(6, 'research/launch-posts.md', examplesMd, 74),
    think(12, 42, 'Open with the night, not with the tool', 'The brief leads with control. A night of work that ends in one question shows control without the word.'),
    tool(74, 0.3, 'read', 'copy/headlines.md', 72, 160, { note: `${lines(headlinesMd).length} lines`, body: { type: 'code', path: 'copy/headlines.md', code: headlinesMd } }),
    fresh(92, 'copy/launch-post.md', postMd, 980, 38),
    think(136, 43, 'Cut it to one page', 'Three paragraphs. Each one says a single thing.'),
  ],
  page: [
    file(0, 'docs/sections.md', sectionsMd, 280),
    tool(7, 0.018, 'list', 'design', 74, 48, { note: '2 files', body: { type: 'terminal', output: 'direction-a.html\ndirection-b.html' } }),
    think(12, 32, 'Reuse the signup form', 'Sections 1 and 6 use the same component. It is on the branch signup-form, already tested.'),
    tool(48, 0.02, 'write', 'src/App.vue', 2100, 38, { add: 64, del: 0 }),
    tool(96, 0.02, 'write', 'src/sections/TheConsole.vue', 2600, 38, { add: 88, del: 0 }),
    bash(141, 2.4, 'pnpm vue-tsc --noEmit', 120, 24, 'no errors', ''),
    tool(148, 2.6, 'browser', 'localhost:5173', 140, 620, { note: '2 widths' }),
    think(156, 24, 'Check the speed goal', 'The goal is 1.5 seconds on a phone. The picture of the console is the one thing that could break it.'),
    bash(182, 9.8, 'node scripts/measure.mjs --device phone --network 4g', 92, 180, '1.3 s', 'load        1.3 s\n  pictures  0.6 s   console.avif, 84 kB\n  scripts   0.4 s\n  fonts     0.2 s\n  page      0.1 s'),
    think(194, 31, 'Ready for a first look', 'All six sections are in. The words are final, the pictures are not.'),
  ],
}
for (const x of scripts.examples!) {
  if (x.arg === 'northlight.example/week')
    Object.assign(x, { state: 'failed', note: 'no answer', cause: 'The page did not answer within 20 seconds. The post is linked from two others, so nothing is lost.', body: { type: 'terminal', output: 'open https://northlight.example/week\nError: timed out after 20.0s' } })
  if (x.arg === 'loomworks.example/notes')
    Object.assign(x, { state: 'failed', note: 'no access', cause: 'The page asks for a login. The Researcher may only read public pages.', body: { type: 'terminal', output: 'open https://loomworks.example/notes\n302 https://loomworks.example/login\nError: not a public page' } })
}
