export const PROJECT = 'Landing page'

export const COMPARISON_TASK = {
  title: 'Compare landing page tools',
  instructions: 'Compare three common ways to build a landing page: a website builder, a static site and a page inside our own app. Save the comparison as docs/comparison.md.',
}

export const BRIEF_TASK = {
  title: 'Write the landing page brief',
  instructions: 'Read the comparison. Ask the owner who the page is for. Then write a short brief for the designer and save it as docs/brief.md.',
}

export const DESIGN_TASK = {
  title: 'Design the landing page',
  instructions: 'Read docs/brief.md. Draw two clearly different directions for the landing page, so that the owner can pick one.',
}

export const DIRECTIONS = {
  A: { name: 'One day on paper', line: 'Tells one morning of work from top to bottom, quiet and set like a letter.' },
  B: { name: 'The whole board', line: 'Shows the company at work first, dense like a tool, with one yellow thing that waits for you.' },
}
export const SAME_AGAIN = 'The same page as before, because a script cannot follow your words.'
export const DESIGN_QUESTION = 'Which direction should the landing page take?'

export const CHAT_TASK = {
  title: 'Answer a question from the chat',
  instructions: 'The owner asked something in the project chat. Find an answer and save it as docs/answer.md.',
}
/** Works at the same time as the one above. Neither needs the other. */
export const CHAT_LIST = {
  title: 'List what is still open',
  instructions: 'The owner asked something in the project chat. List what he has to decide himself and save it as docs/open-points.md.',
}
export const CHAT_REASON = 'An answer and a list of open points do not depend on each other, so two agents work at the same time. This is the demo, so a script does the work.'
export const CHAT_READY = 'Both are ready: docs/answer.md and docs/open-points.md. This is the demo, so a script wrote them.'

export const CHAT_ANSWER = 'This is the demo, so a script answers and not a model. The real coordinator reads your message, gives work to an agent, or answers from finished files. Ask me to compare something, and two agents start at the same time.'

export const CHAT_NOTE = `# An answer from the demo

*This text comes from the Corpo demo. No model wrote it and nothing was researched.*

With a real model the Researcher would search the web here, open the pages and give a link for each claim.
`

export const CHAT_POINTS = `# Open points

*This text comes from the Corpo demo. No model wrote it.*

- Which of the options fits your budget.
- Until when it has to be ready.
`

export const COMPARISON = `# Three ways to build the landing page

*This text comes from the Corpo demo. No model wrote it and nothing was researched.*

| Way | Good | Less good |
|---|---|---|
| Website builder | Ready in a day, no code | Monthly cost, hard to move away |
| Static site | Fast, cheap to run, easy to move | Each change needs someone who knows the code |
| Page in our own app | One place for everything | A mistake on the page can stop the app |

## Advice

Take the static site. It loads fast, costs almost nothing and does not touch the app. A website builder is the better choice only when the text changes every day.
`

export const brief = (audience: string): string => `# Landing page brief

*This text comes from the Corpo demo. No model wrote it.*

**Who it is for:** ${audience.replace(/\s+/g, ' ').trim() || 'not decided yet'}

**Goal:** a visitor understands in ten seconds what Corpo does and leaves an email address.

## What the page needs

1. One sentence that says what Corpo does.
2. A picture of a project with agents at work.
3. Three short points: you give the goal, agents do the work, you decide.
4. One field for an email address and one button.

## How it is built

As a static site, as the comparison advises (docs/comparison.md).

## Not on the page

Prices, a blog and customer logos. We have none of them yet.
`
