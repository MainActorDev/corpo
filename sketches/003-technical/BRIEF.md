# Round 003: the technical version, two screens

`src/` is a copy of `../002-full-mockup/src`. Change this copy only; round 002 stays as it is.
Redraw two screens and the shell around them: **project chat with a thread open** (`#/projects/landing/form`, Frontend Engineer working) and **agent profile** (`#/company/engineer`). Other routes only need to keep working; their looks come after the owner's verdict.
Effort limit: about 45 minutes. At the limit, hand over what works and list what is missing. Don't keep re-testing finished parts.

## Owner's words
- "it bothers me that it looks less technical". Asked whether it hides technical detail or looks too soft: "both".
- Earlier: "I don't like 'how simple' it is now". A page of equal bordered text boxes was "super and really ugly and lame". He dislikes screens "full of texts".
- "Use this https://www.ai-elements-vue.com". He likes: the project chat with threads, "Needs you", and "clear KPI or stats in Homepage".

## 1. Show what is really happening
The owner should see the machine working, at a glance first and in full on demand.
- **Thread as a run:** run ID, state, model (`glm-5.4`), elapsed time against the limit, tokens in and out, context used, number of tool calls. Then a step timeline: reasoning (folded), tool calls with name, main argument, duration and exit state, file changes with added and removed lines, a terminal with real-looking output, test results, and one failed step with its cause and the retry that fixed it.
- **Chat:** thread posts carry a compact run line (ID, model, time, tokens, tool calls) and the real result: a diff, test results or terminal tail. Handoffs name the files delivered.
- **Agent profile:** model and settings, system instructions shown as a file with line numbers, tools with their permission (allow, ask, deny) and scope, limits, recent runs as a dense table (ID, task, state, duration, tokens, tool calls), working folder and environment names (never values), current run live.
- Use the library's parts wherever they fit: terminal, stack-trace, code-block, commit, file-tree, test-results, context, tool, reasoning, sandbox, environment-variables, agent. Source: `~/.hermes/cache/scratch/aico-refs/aev/packages/elements/src`.
- Details must be believable and agree with each other: times add up, line counts match the diff shown, IDs repeat correctly, commands match their output. Someone who writes code will read them.

## 2. A sharper look
- No cartoon portraits and no pastel panels. Each agent gets a small square role mark: one consistent, simple geometric set, monochrome, recognisable at 20 px. Not initials.
- Geist Mono (`src/assets/GeistMono-Variable.ttf`, OFL) for IDs, numbers, times, paths, code and labels of data. Geist for sentences.
- Tighter: 4 px grid, 28 to 32 px rows, 13 px base for data, radius 4 to 6 px, hairline dividers instead of cards, less empty space. Text never under 12 px.
- Neutral surfaces. Colour only carries meaning: blue acts, green passed or added, red failed or removed, amber needs the owner.
- Light and dark must both be finished. Judge the dark one as the main one.
- Avoid the costume: no neon, glow, gradients, fake matrix text, ASCII art, scan lines or decorative grids. It should look like a precise tool made by people who care about type.

## Keep
- Layout: icon bar, project sidebar with Needs you and thread statuses, chat in the middle, thread on the right.
- Plain English for questions to the owner. Technical detail sits around them, never inside them.
- Overview first: each step is one row until opened. No walls of text and no rows of equal boxes.
- Status is icon plus word. Time used is never drawn as work completed.
- Everything that looks clickable works: open and close steps, copy an ID or command, filter steps by type, follow the live output or pause it, stop, more time, change a tool permission.
- Phone at 390 px: works, targets at least 44 px, wide code scrolls inside its own box.
- No sideways page scroll, visible keyboard focus, no employer names or absolute paths, no network requests. Colours in the output stay plain hex or rgb, as `src/vite.config.mjs` does. Keep `window.DESIGN` working.

## Check, once
Shoot both screens at 1440x900 dark and light, and 390x844 dark. Compare with `../002-full-mockup/shots/1440x900-4-thread.png` and `1440x900-agent.png`: the difference must be obvious at first sight. Look at every screenshot yourself; fix what looks cramped, dull, clipped or like a costume. Run the clicks above and record page errors.

## Deliver
`index.html`, `src/`, `shots/`, `README.md` (what changed, library parts used and changed, checked, not checked). No commits.
