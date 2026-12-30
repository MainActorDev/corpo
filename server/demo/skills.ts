// The skills of the demo: one with three versions, one that nobody uses, and one whose corpo.json cannot be read.
import type { SkillDraft, SkillSetting } from '../src/api-types.ts'
import type { Store } from '../src/db/store.ts'
import { addSkill, changeSkill, setUse } from '../src/engine/skills.ts'

const field = (id: string, label: string, kind: SkillSetting['kind'], value: string, choices: string[] = []): SkillSetting => ({ id, label, kind, value, choices })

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
const toneForm = [
  field('brand', 'Name of the brand', 'text', 'Northwind'), field('formal', 'How formal', 'choice', 'Neutral', ['Casual', 'Neutral', 'Formal']),
  field('words', 'Most words in a sentence', 'number', '18'), field('emoji', 'Emoji are allowed', 'yes or no', 'no'),
]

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


const draft = (name: string, description: string, body: string, more: Partial<SkillDraft> = {}): SkillDraft => ({ name, description, body, files: [], settings: [], broken: null, ...more })
const toneLine = 'How we sound in every text for customers. Use it when you write or correct a page, a post or a message.'
const landingLine = 'Order and rules for the words on a landing page. Use it for a page that sells or explains one thing.'
const factLine = 'Checks numbers, names and quotes against their first source. Use it before a text with facts is handed in.'
const examples = { path: 'examples.md', text: toneExamples }
const checklist = { files: [{ path: 'checklist.md', text: landingChecklist }] }
const sources = { files: [{ path: 'sources.md', text: sourcesText }] }

/** The Designer opens it in the script of the demo. */
export const OPENED = 'landing-page-copy'
/** Every version of each skill, oldest first. */
const SKILLS: SkillDraft[][] = [
  [
    draft('tone-of-voice', 'How we sound.', `${toneBody.slice(0, toneBody.indexOf('## Before you hand')).trimEnd()}\n`, { files: [examples], settings: toneForm.slice(0, 2) }),
    draft('tone-of-voice', toneLine, toneBody, { files: [examples], settings: toneForm.slice(0, 2) }),
    draft('tone-of-voice', toneLine, toneBody, { files: [examples, { path: 'words-to-avoid.md', text: toneAvoid }], settings: toneForm }),
  ],
  [draft(OPENED, landingLine, landingBody.replace('- Do not write a second offer on the page.\n', ''), checklist), draft(OPENED, landingLine, landingBody, checklist)],
  [draft('fact-check', factLine, `${factBody.split('\nTwo pages')[0]}\n`, sources), draft('fact-check', factLine, factBody, { ...sources, settings: [field('sources', 'Sources for each claim', 'number', '2')] })],
  [draft('weekly-report', 'One page about the week: done, not done, decisions, next. Use it when a weekly report is asked for.', weeklyBody)],
  [draft('interview-notes', 'Turns the text of a talk with a customer into short notes. Use it when a transcript is in the files.', interviewBody, { files: [{ path: 'template.md', text: interviewTemplate }] })],
  [draft('seo-basics', 'What a page needs so that people find it. Use it for titles, addresses and texts of public pages.', seoBody, { broken: seoBroken })],
]

/** Only inside write(). */
export function seedSkills(store: Store, { researcher, manager, designer }: Record<'researcher' | 'manager' | 'designer', string>): void {
  const ids = new Map(SKILLS.map(([first, ...later]) => {
    const { skillId } = addSkill(store, first!)
    for (const [i, next] of later.entries()) changeSkill(store, skillId, i + 1, next)
    return [first!.name, skillId]
  }))
  const give = (agentId: string, name: string, use: 'fits' | 'always', values: Record<string, string> = {}) => setUse(store, ids.get(name)!, agentId, { on: true, use, values })
  give(manager, 'tone-of-voice', 'always', { formal: 'Formal', words: '20' })
  give(manager, 'fact-check', 'fits')
  give(manager, 'weekly-report', 'fits')
  give(designer, 'tone-of-voice', 'fits', { formal: 'Casual' })
  give(designer, OPENED, 'fits')
  give(researcher, 'fact-check', 'always', { sources: '3' })
  give(researcher, 'seo-basics', 'fits')
}
