# Round 001: the project room, two sketches

Goal: two clickable sketches of the same screen and story, so the owner can pick a layout.
Effort limit: about 60 minutes. At the limit, hand over what works and list what is missing. Do not keep polishing or re-testing finished parts.

## Owner's words
- "One chat per project with 'Threads' system (grouped by task context). Think of thread system in Slack of Discord"
- Departments (Research, Products, Engineering, Marketing) hold agents; "each agents is like a job role".
- "Every feature that does specific task should be treated or created as plugin."
- About the look: "Use this https://www.ai-elements-vue.com". So the look is AI Elements Vue as it ships. Do not invent a palette, a theme or a metaphor.
- He called an earlier agent-made page "super and really ugly and lame": it was rows of equal bordered text boxes. He dislikes screens "full of texts". Finish matters.

## Build with the real library, install nothing
- Source (Apache-2.0, read-only): `~/.hermes/cache/scratch/aico-refs/aev`. Components in `packages/elements/src/*`, base components in `packages/shadcn-vue/components/ui/*`, `cn` in `packages/shadcn-vue/lib/utils`, usage examples in `packages/examples/src`, tokens in `apps/www/assets/css/tailwind.css` (light and dark), colour mapping in `apps/www/tailwind.config.js`.
- Tools: `../steward/console/web/node_modules` has vue, vite, @vitejs/plugin-vue, tailwindcss 4, @tailwindcss, reka-ui, @lucide/vue, @vueuse, class-variance-authority, clsx, tailwind-merge, tw-animate-css and playwright. Symlink that node_modules into a build folder in scratch. NEVER run npm/pnpm/npx install, never write inside the steward folder (set Vite `cacheDir` to scratch).
- Copy the components you use into `src/` and change only what is needed to compile: `@repo/shadcn-vue` alias, type-only `ai` imports, and packages we lack (`vue-stick-to-bottom` -> plain scroll box; markdown rendering -> plain HTML; `motion-v` -> CSS). List every such change in README.md.
- Use at least: conversation, message, prompt-input, task, tool, confirmation, queue or plan, artifact, sources, shimmer or loader. Where the library has a component for the job, use it instead of a new one.
- Output: ONE self-contained HTML file per variant (JS and CSS inlined, no network requests): `a-channel/index.html`, `b-workbench/index.html`.

## The story (same data in both)
Project "Steward landing page". The owner is "You". Agents: Researcher (Research), Product Manager (Product), Designer (Design). The Coordinator only routes messages and is not a boss. Plugin: Web search, used by the Researcher.

Threads:
1. "Compare Steward with similar tools": Researcher, done. Result: "Comparison, 1 page" (Mastra, LangGraph, Langfuse), with sources from the Web search plugin.
2. "Write the page brief": Product Manager, working, 6 of 15 min used. The comparison was delivered before the agent started: show that as a clear handoff row "Comparison received from Researcher", openable. Also shows one quiet line "Resumed after a restart".
3. "Design two directions": Designer, waiting for you: a card with two direction thumbnails (draw two small, clearly different page miniatures) and "Pick A" / "Pick B" / "Neither".
4. "Collect launch post examples": Researcher, stopped at its time limit (10 of 10 min): "3 of 5 examples found", with "Give 10 more min" / "Accept as is".
5. "Write the launch post": Product Manager, "Waiting its turn" after thread 2. Must look calm, not like an error.

Needs you: 2 items (threads 3 and 4), each a plain question with its action.
Main stream: You ask for the landing page; the Coordinator answers in one line and opens threads; live cards for threads; the comparison result.

## Variant A: Channel (Slack-like)
Left: project list, then this project's threads, "Needs you (2)" on top. Centre: the project stream with compact live thread cards. Clicking a thread opens it in a right-hand panel beside the stream. Composer at the bottom of both; `@` opens an agent picker.
Idea: the project conversation is home.

## Variant B: Workbench (thread first)
Left: one narrow list grouped as Needs you / Working / Waiting its turn / Done, with "Project chat" pinned on top. Centre: the selected thread at full width. Right: the thread's result (artifact) or, while working, what it received and its limits. Opens on the Designer thread that needs the owner.
Idea: what needs you is home, and results sit beside the talk.

They must differ in layout and what comes first, not in colour. Keep both mainstream; no invented controls.

## Rules
- Lean text: names, status, one action. Rows are one or two short lines; tool steps are folded. Aim for under 180 visible words at 1440x900 in the default view.
- Statuses: Working / Needs you / Waiting its turn / Stopped at limit / Done. Icon plus word, never colour alone. "Working" shows time used against the limit.
- Agents: initials avatar plus role name; department as quiet secondary text. No human names.
- Not everything in a bordered box: use space, dividers and type for structure; keep cards for things you act on.
- No emoji, exclamation marks, decorative ellipses or gradients. Plain English.
- Everything visible that looks clickable must work: open each thread, pick a direction (the item leaves Needs you and the Designer thread goes to Done), extend the limit (goes to Working), accept, open the comparison, send a message (appears), light/dark switch.
- Works at 1440, 1280, 760 and 375 px wide: panels become a sheet or a back-navigated view; no sideways scroll; composer always inside the window. Visible keyboard focus.
- No employer names and no absolute paths in committed files.

## Check, once
Playwright with the installed Chrome at 1440x900, 1280x800, 760x900 and 375x812, light, plus 1440 dark. Look at every screenshot yourself, fix real defects, re-shoot only those. Run through every action above and record page errors. Save shots in `shots/`.

## Deliver
`a-channel/index.html`, `b-workbench/index.html`, `src/`, `shots/`, and `README.md` (how to build, components used, changes to library code, word counts, what was checked, what was not). No commits.
