// The sample company. Every number on a page is counted from the lists in here.
export type Kind = 'text' | 'number' | 'choice' | 'yesno'
/** One line of the settings form. `value` is what an agent gets until it has its own. */
export interface Field { id: string, label: string, kind: Kind, value: string, choices: string[] }
export interface TextOf { path: string, text: string }
export interface Version {
  nr: number, at: number, by: string, changed: string
  description: string, body: string, files: TextOf[], form: Field[]
  /** The text of corpo.json, only while it cannot be read. */
  broken: string | null
}
export interface Use { on: boolean, when: 'fits' | 'always', values: Record<string, string> }
export interface Skill { id: string, name: string, versions: Version[], uses: Record<string, Use> }

/** The clock of the sample: Wednesday, 30 December 2026, 14:20. */
const day = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).getTime()
export const NOW = day(30, 14, 20)
const opened = Date.now()
export const sampleNow = () => NOW + Date.now() - opened

const yes = (values: Record<string, string> = {}, when: Use['when'] = 'fits'): Use => ({ on: true, when, values })
const field = (id: string, label: string, kind: Kind, value: string, choices: string[] = []): Field => ({ id, label, kind, value, choices })

const toneBody = `# Tone of voice

Write the way we talk to a customer at the counter: friendly, clear and short.

## Before you write

1. Say in one sentence who reads this and what they want.
2. Look at the settings of this skill. They say how formal the text is.
3. Read examples.md and pick the example that is closest.

## While you write

- Speak to one person. Write "you", not "our customers".
- Start with what the reader gets. The reason comes after it.
- One thought in each sentence.
- Use the word that the reader uses. Look into words-to-avoid.md.
- Write numbers as digits: 3 days, not three days.

## Before you hand it in

Read it aloud. Where you have to breathe in the middle, make two sentences.
Where it sounds like an advert, take the adjective out.
`
const toneExamples = `# Examples

## A late delivery

Not like this: We regret to inform you that your order has been subject to a delay.
Like this: Your order comes on Friday, one day late. We have paid the shipping back.

## A new feature

Not like this: We are thrilled to introduce our all-new calendar experience!
Like this: You can now see all your bookings in one calendar.

## A mistake of ours

Not like this: Some users may have experienced issues.
Like this: Yesterday from 9:00 to 9:40 you could not sign in. It was our mistake.
`
const toneAvoid = `# Words to avoid

- solution: say what it is
- leverage: use
- in order to: to
- seamless, powerful, unique: leave them out
- please note that: leave it out
- as soon as possible: name the day
`
const toneForm = [field('brand', 'Name of the brand', 'text', 'Northwind'), field('formal', 'How formal', 'choice', 'Neutral', ['Casual', 'Neutral', 'Formal']), field('words', 'Most words in a sentence', 'number', '18'), field('emoji', 'Emoji are allowed', 'yesno', 'no')]

const landingBody = `# Landing page copy

A landing page has one reader, one promise and one button.

## Order of the page

1. Headline: the result for the reader, at most 9 words.
2. One line below it: for whom, and how it works.
3. The button: a verb and what happens. "Book a table", not "Submit".
4. Three reasons, each with a fact from the brief.
5. One answer to the biggest doubt.
6. The same button again.

## Rules

- Take facts only from the brief. Where one is missing, write [FACT NEEDED].
- Do not write a second offer on the page.
- Use checklist.md before you hand it in.
`
const landingChecklist = `# Checklist

- Can a stranger say after 5 seconds what this is?
- Is there exactly one thing to do?
- Does each reason hold a number, a name or a date?
- Does the page work without the pictures?
`
const factBody = `# Fact check

Check every claim before it leaves the house.

1. List each number, name, date and quote in the text.
2. Look for the first source, not for a page that repeats it.
3. Write next to each claim: right, wrong or not found, and the link.
4. A claim that is not found does not stay in the text.

Two pages that copied from each other count as one source.
Say when the source was written. Prices older than 6 months need a new look.
`
const sourcesText = `# Good sources first

1. The company or office that made the number
2. Laws, statistics offices, published studies
3. Newspapers that name their source
4. Everything else: only as a hint where to look
`
const weeklyBody = `# Weekly report

One page that can be read in 2 minutes.

- Done: what is finished, with a link to the file.
- Not done: what was planned, and why it waits.
- Decisions: what the owner must decide, each with a proposal.
- Next week: at most 3 things.

Count from the files. Do not write "good progress".
`
const interviewBody = `# Interview notes

Turn the text of a talk into notes that somebody can use a month later.

1. Write down who spoke, when, and what their job is.
2. Keep the words of the person for anything surprising, as a quote.
3. Keep apart what they do and what they say they would do.
4. End with the 3 problems that came up most, and how often.

Leave out names of other people.
`
const interviewTemplate = `# Notes: [name], [date]

- Job:
- What they do today:
- Quotes:
- Problems, with how often:
- Open questions:
`
const seoBody = `# SEO basics

Help people find the page. Write for them first.

- One page answers one question.
- The title says the answer in at most 60 characters.
- The address is short and has no date.
- Each picture has a text that says what it shows.
- Link to 2 or 3 of our own pages that help next.

Do not repeat a word only for the search engine.
`
/** A comma is missing at the end of line 3. */
const seoBroken = `{
  "settings": [
    { "id": "language", "label": "Language of the page", "kind": "text", "value": "English" }
    { "id": "links", "label": "Links to our own pages", "kind": "number", "value": "3" }
  ]
}
`

type Draft = Omit<Version, 'broken' | 'form' | 'files' | 'by'> & Partial<Version>
const version = (v: Draft): Version => ({ by: 'Sam', files: [], form: [], broken: null, ...v })
const toneLine = 'How we sound in every text for customers. Use it when you write or correct a page, a post or a message.'

export const sampleSkills = (): Skill[] => [
  {
    id: 'tone-of-voice', name: 'tone-of-voice',
    versions: [
      version({ nr: 3, at: day(29, 16, 40), changed: 'files and settings', description: toneLine, body: toneBody, files: [{ path: 'examples.md', text: toneExamples }, { path: 'words-to-avoid.md', text: toneAvoid }], form: toneForm }),
      version({ nr: 2, at: day(15, 10, 12), changed: 'description and text', description: toneLine, body: toneBody, files: [{ path: 'examples.md', text: toneExamples }], form: toneForm.slice(0, 2) }),
      version({ nr: 1, at: day(8, 9, 30), changed: '', description: 'How we sound.', body: toneBody.slice(0, toneBody.indexOf('## Before you hand')).trimEnd() + '\n', files: [{ path: 'examples.md', text: toneExamples }], form: toneForm.slice(0, 2) }),
    ],
    uses: { 'product-manager': yes({ formal: 'Formal', words: '20' }, 'always'), 'designer': yes({ formal: 'Casual' }) },
  },
  {
    id: 'landing-page-copy', name: 'landing-page-copy',
    versions: [
      version({ nr: 2, at: day(16, 11, 5), changed: 'text', description: 'Order and rules for the words on a landing page. Use it for a page that sells or explains one thing.', body: landingBody, files: [{ path: 'checklist.md', text: landingChecklist }] }),
      version({ nr: 1, at: day(9, 15, 20), changed: '', description: 'Order and rules for the words on a landing page. Use it for a page that sells or explains one thing.', body: landingBody.replace('- Do not write a second offer on the page.\n', ''), files: [{ path: 'checklist.md', text: landingChecklist }] }),
    ],
    uses: { designer: yes() },
  },
  {
    id: 'fact-check', name: 'fact-check',
    versions: [
      version({ nr: 2, at: day(11, 14, 2), changed: 'text and settings', description: 'Checks numbers, names and quotes against their first source. Use it before a text with facts is handed in.', body: factBody, files: [{ path: 'sources.md', text: sourcesText }], form: [field('sources', 'Sources for each claim', 'number', '2')] }),
      version({ nr: 1, at: day(10, 9, 48), changed: '', description: 'Checks numbers, names and quotes against their first source. Use it before a text with facts is handed in.', body: factBody.split('\nTwo pages')[0] + '\n', files: [{ path: 'sources.md', text: sourcesText }] }),
    ],
    uses: { 'researcher': yes({ sources: '3' }, 'always'), 'product-manager': yes() },
  },
  {
    id: 'weekly-report', name: 'weekly-report',
    versions: [version({ nr: 1, at: day(18, 17, 30), changed: '', description: 'One page about the week: done, not done, decisions, next. Use it when a weekly report is asked for.', body: weeklyBody })],
    uses: { 'product-manager': yes() },
  },
  {
    id: 'interview-notes', name: 'interview-notes',
    versions: [version({ nr: 1, at: day(22, 13, 15), changed: '', description: 'Turns the text of a talk with a customer into short notes. Use it when a transcript is in the files.', body: interviewBody, files: [{ path: 'template.md', text: interviewTemplate }] })],
    uses: {},
  },
  {
    id: 'seo-basics', name: 'seo-basics',
    versions: [version({ nr: 1, at: day(28, 8, 40), changed: '', description: 'What a page needs so that people find it. Use it for titles, addresses and texts of public pages.', body: seoBody, broken: seoBroken })],
    uses: { researcher: yes() },
  },
]

/** The folder that both buttons of the import take. Its text is already without the characters that nobody can see. */
export const sampleImport = {
  name: 'link-check',
  description: 'Finds links that lead nowhere. Use it before a page goes online or when somebody reports a dead link.',
  body: `# Link check

Find every link on a page that leads nowhere, and say what to do with it.

## Steps

1. Collect all links of the page, also those on pictures and in the footer.
2. Run scripts/check_links.py with the address of the page.
3. Look up each code in references/status-codes.md.
4. Write a table: link, code, what the reader sees, what to do.

## What to do with a dead link

- The page moved: link to the new address.
- The page is gone: take the link out, and say so in the table.
- The page answers slowly: try again after 10 minutes before you call it dead.

## Without the program

Open each link by hand, at most 30 for a page. Say in the table that you did it by hand.
`,
  files: [
    { path: 'references/status-codes.md', text: `# Status codes

- 200: fine
- 301, 308: moved for good, link to the new address
- 302, 307: moved for now, leave the link
- 403: closed for us, open it in a browser before you call it dead
- 404: not there
- 410: gone for good, take the link out
- 500 to 599: the other server has a problem, try later
` },
    { path: 'scripts/check_links.py', text: `import sys
import urllib.error
import urllib.request


def code_of(address):
    try:
        with urllib.request.urlopen(address, timeout=10) as answer:
            return answer.status
    except urllib.error.HTTPError as problem:
        return problem.code


for line in sys.stdin:
    address = line.strip()
    if address:
        print(address, code_of(address))
` },
  ] as TextOf[],
  hidden: [['SKILL.md', 11], ['references/status-codes.md', 3]] as [string, number][],
  leftOut: [['assets/example-report.png', 'not a text file'], ['assets/old-reports.zip', 'not a text file'], ['data/all-links.csv', '2.4 MB, and a skill may have 1 MB in total']] as [string, string][],
}

export interface Task { id: string, agent: string, title: string, asks: string, start: number, always: [string, number][], opens: [string, number][], reads: string[], writes: TextOf, says: string, could?: string }
/** The work of this week, oldest first. */
export const tasks: Task[] = [
  { id: 'compare-pages', agent: 'researcher', title: 'Compare five pages', asks: 'Look at five pages that offer a booking tool. Write down what each promises and what it costs.', start: day(28, 9, 10), always: [['fact-check', 2]], opens: [['seo-basics', 1]], reads: [], writes: { path: 'research/five-pages.md', text: '# Five pages\n\n- 4 of 5 put the price on the first page.\n- 2 of 5 say how long the setup takes.\n- None shows what happens after the free month.\n' }, says: 'Five pages are compared. The clearest gap: nobody says what happens after the free month.' },
  { id: 'landing-brief', agent: 'product-manager', title: 'Write the brief for the landing page', asks: 'Turn the comparison into a brief for our landing page.', start: day(28, 10, 5), always: [['tone-of-voice', 2]], opens: [['fact-check', 2]], reads: ['research/five-pages.md'], writes: { path: 'brief/landing-page.md', text: '# Brief: landing page\n\nGoal: a visitor starts the free month without a call.\n\n1. Say what happens after the free month.\n2. Show the price on the first page.\n3. Setup takes 10 minutes.\n' }, says: 'The brief is ready. It asks for one page with one button.' },
  { id: 'landing-page', agent: 'designer', title: 'Draw the landing page', asks: 'Draw the landing page from the brief.', start: day(28, 13, 30), always: [], opens: [['landing-page-copy', 2], ['tone-of-voice', 2]], reads: ['brief/landing-page.md'], writes: { path: 'pages/landing.html', text: '<h1>Take bookings while you work</h1>\n<p>Set up in 10 minutes. The first month is free.</p>\n<a href="/start">Start the free month</a>\n' }, says: 'The landing page is drawn, with one button and three reasons.' },
  { id: 'check-numbers', agent: 'researcher', title: 'Check the numbers in the brief', asks: 'Check every number in the brief for the landing page.', start: day(29, 9, 20), always: [['fact-check', 2]], opens: [], reads: ['brief/landing-page.md'], writes: { path: 'research/numbers.md', text: '# Numbers in the brief\n\n- Setup takes 10 minutes: right, measured in 12 of our own setups.\n- Free month: right, 30 days.\n' }, says: 'Both numbers are right. The sources stand next to them.', could: 'seo-basics' },
  { id: 'weekly', agent: 'product-manager', title: 'Write the report of last week', asks: 'Write the weekly report for the week that ended on Sunday.', start: day(29, 11, 0), always: [['tone-of-voice', 2]], opens: [['weekly-report', 1]], reads: ['brief/landing-page.md'], writes: { path: 'reports/week-52.md', text: '# Week 52\n\nDone: list of pages to compare.\nNot done: brief, it waited for the comparison.\nDecision: show the price on the first page? Proposal: yes.\n' }, says: 'The report fits on one page and has one decision for you.' },
  { id: 'pricing-page', agent: 'designer', title: 'Draw the pricing page', asks: 'Draw a pricing page that fits the landing page.', start: day(30, 9, 5), always: [], opens: [['landing-page-copy', 2], ['tone-of-voice', 3]], reads: ['pages/landing.html', 'brief/landing-page.md'], writes: { path: 'pages/pricing.html', text: '<h1>One price, everything in it</h1>\n<p>The first month is free. After it you pay for each month, and you can stop on any day.</p>\n<a href="/start">Start the free month</a>\n' }, says: 'The pricing page is drawn. It answers what happens after the free month.' },
  { id: 'questions', agent: 'researcher', title: 'Find questions that customers ask', asks: 'Find the ten questions that customers ask most before they buy a booking tool.', start: day(30, 9, 50), always: [['fact-check', 2]], opens: [], reads: [], writes: { path: 'research/questions.md', text: '# Questions before buying\n\n1. What happens after the free month?\n2. Can I take my bookings with me?\n3. Does it work on my phone?\n' }, says: 'The questions are in order of how often they came up.', could: 'seo-basics' },
  { id: 'questions-page', agent: 'product-manager', title: 'Write the questions and answers page', asks: 'Write a page with the most asked questions and short answers. Every fact needs a source.', start: day(30, 10, 40), always: [['tone-of-voice', 3]], opens: [['fact-check', 2]], reads: ['research/questions.md', 'research/numbers.md'], writes: { path: 'pages/questions.md', text: '# Questions and answers\n\n## What happens after the free month?\n\nYou pay for each month. You can stop on any day.\n\n## How long does the setup take?\n\n10 minutes.\n' }, says: 'The page has the most asked questions. Each answer has its source in the notes.' },
]
/** How often a skill was opened this week. A skill in the instructions is always there, so it is never opened. */
export const openedThisWeek = (id: string) => tasks.flatMap(t => t.opens).filter(([name]) => name === id).length
