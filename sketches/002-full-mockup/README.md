# Round 002: full product mockup, passes 1 and 2

One clickable app in one file. Open `index.html` in a browser. Sample sign-in: password `steward`, code `246810`.

| Screen | Address |
|---|---|
| Sign in, two-step code, reset link | `#/signin` |
| Home | `#/home` |
| Project chat | `#/projects/landing` |
| Thread, or its result | `#/projects/landing/design`, `#/projects/landing/compare?doc=comparison` |
| Decision view | `#/projects/landing/decide` (`?view=A`, `?neither=1`) |
| Phone only tabs | `#/projects`, `#/needs`, `#/more` |
| First-time setup, 4 steps | `#/setup` (`?step=1` to `4`) |
| New project | `#/projects/new` |
| Board, Files, one file | `#/projects/landing/board`, `/files`, `/files?doc=comparison` |
| Departments, profile, hire | `#/company`, `#/company/designer`, `#/company/hire` |
| Plugin library, plugin page | `#/plugins`, `#/plugins/video-cutter`, `#/plugins/page-analytics` (asks for access) |
| Activity and usage | `#/activity` |
| Settings | `#/settings/` + `profile`, `company`, `models`, `limits`, `notifications`, `secrets`, `appearance`, `server` |

Sample AI key that works: `sk-sample-1234`. Any other text shows the failure. Setup opens from the account menu, or from More on a phone.

Direct addresses open without signing in, so that a screen can be shared. A real build must guard them.

## Build

```
MODULES=<node_modules with vue, vue-router, vite, tailwindcss 4, reka-ui> BUILD=<scratch folder> sh src/build.sh
cd <scratch folder>
sh src/check/all.sh <this folder>/index.html <this folder>/shots
sh src/check/pass2.sh <this folder>/index.html <this folder>/shots
node src/check/story.mjs <this folder>/index.html 1440x900
TOOLS=<folder with walk.js and record.js> node src/check/design.mjs <this folder>/index.html -
```

Nothing is installed. The build runs in the scratch folder.

## Structure

- `src/state/`: all sample data and every change to it. Views never change threads, files, agents or plugins on their own; settings controls write to `settings` directly.
  - `data.ts` threads, agents, projects. `store.ts` threads, files, projects, hiring, plugin access, `stats`, `usage`. `log.ts` the sample clock, the activity log, past weeks, plugins. `roles.ts` ready roles. `settings.ts` settings and AI models. `reset.ts` puts everything back.
- `src/router.ts`: routes. `src/to.ts`: `v-to="path"`, a click that opens an address. `src/size.ts`: screen width for code (`phone`, `atLeast(px)`). `src/design.ts`: `window.DESIGN`.
- `src/shell/`: icon bar, bottom bar, page bar, `BackBar`, search, notifications, account menu.
- `src/views/`: one file per screen. `src/views/project/`: sidebar, project bar (Chat, Board, Files), chat, thread, one file. `src/views/settings/`: one file per section.
- `src/parts/`: shared parts: `AgentPortrait`, `StatusLabel`, `Preview` (a real result, cropped), `LiveWork` (work being made), `DecisionCard`, `NeedsTime`, `NeedsDirection`, `ThreadLink`, `Composer`.
  New: `PortraitTile`, `looks.ts` (portrait and department colours), `AgentDesk` (what an agent has in front of it), `ExamplesFound`, `PluginMark`, `UsagePanel`, `KeyTest`, `SettingRow`, `Toggle`, `Segments`, `Stepper`, `Rule`, `PairCode`.
- `src/docs/`: the results themselves, and the two landing page directions as real 1200 px pages.
- `src/elements/`, `src/shadcn-vue/`: library copies.

### Add a screen

1. Add the view. Start with `<BackBar>` and one scrolling area.
2. Add it to `src/router.ts`, and to `groups` in `src/design.ts` for the design file. `meta.focus` hides the phone bottom bar, `meta.bare` hides the whole shell.
3. New sample data goes in `state/data.ts`, new actions in `state/store.ts`.

A new result: add its id to `DocId`, its title to `docs`, and its drawing to `docs/DocBody.vue`. Previews then work everywhere.

## Behaviour

- The sample clock starts at 09:41 and runs fast: 20 real seconds are one minute. Steps move on, threads finish, reach their limit, and start the threads that wait for them.
- After a pick, the Frontend Engineer receives the design. It starts building when the signup form is done.
- "Neither" asks for feedback, says what happens next, and gives the Designer 15 more min.
- Offline: live updates pause and messages wait until the connection is back. Start it from the account menu, or from More on a phone.
- Agent replies are fixed sample sentences.
- Home, Company, Board, Activity and Limits count the same threads. Weeks before this one are fixed samples, and the AI plan is shared out by agent minutes, which is only a guess.
- Installing a plugin gives it to nobody. The page then asks which agents may use it.
- A comparison, a set of questions and every new result wait for approval in Files. Asking for changes also writes the note into the thread; the sample agent does not make a new version.

## Home stats

Added after the owner asked: "show clear KPI or stats in Homepage". `src/parts/HomeStats.vue`, counted by `stats` in `src/state/store.ts`: tasks done this week by day, landing page progress, agent time by agent, AI plan used. The first three come from the threads and move with them. Last week's number and the AI plan are fixed samples: whether the AI provider reports plan use still has to be checked.

## Changes to approved screens

- **Project chat:** wider column, one unit for each thread (large picture on top, way in below), A and B large and named, larger names and text. The open thread shows as one line in the chat.
- **Thread:** panel up to 576 px (was 464), sidebar 240 px while it is open. The task, the received file and the finished steps fold into one strip, so the answer and the decision come first.
- **Home:** the examples are a list with a name and source each, and two rows "Not found yet". A free agent opens its profile. Stats row: same look, the ring is now one drawn path.
- **Soft text in light mode:** `--muted-foreground` from `215.4 16.3% 46.9%` to `215.4 16.3% 44%`. Contrast 5.27 on white and 4.81 on `--muted` (was 4.76 and 4.34).
- Search also finds plugins, and an agent opens its profile. The icon bar shows a count on Plugins while one waits. The sidebar has a "New project" button.
- Small code previews use smaller type in narrow places.

## For the design file

`window.DESIGN` has `flow`, `modes`, `tokens`, `render(id, mode)` and `ready()`. `render` returns the app's root at once; the screen is finished about 60 ms later (`ready()` is a promise for that).

- 47 screens in 9 groups: 37 at 1440 wide, 10 at 390 (ids end in `-phone`). Longer content makes the screen taller.
- Token names start with `c-`, values are hex, made from the library tokens at build time.
- The build also turns `oklch`, `oklab` and `color-mix` into plain sRGB, and width rules into container rules, so a phone screen can be drawn in a wide window. The look is the same.
- While drawing, small pages use `zoom` in place of a transform, moving text is still, and nothing scrolls inside.
- Differences from the live app: the chat shows today only (the last two posts beside an open thread), and on a phone A and B sit side by side where the app swipes. The phone decision shows A.

## Library

AI Elements Vue: conversation, message, prompt-input, attachments, task, tool, confirmation, artifact, sources, shimmer, loader, suggestion, web-preview. Base parts: button, popover, dropdown-menu, dialog, sheet, command, pin-input, input, label, textarea, kbd and others.
Colours are the library's tokens. Portraits and drawn pages have their own colours.

Changes to library code, on top of the list in `../001-project-room/README.md`:

- Button, menu items, command items and the close buttons of sheet and dialog: at least 44 px under 768 px.
- Tooltip: dark in place of blue, because blue means "act here".
- `Conversation`: also exposes its scroll box and scrollbar width, so the composer lines up with the messages.
- `attachments`: hover card left out, types from `src/shims/ai.ts`, and the remove button is always visible.
- `WebPreviewBody`: a slot can replace the iframe.
- Mono font: system fallbacks added.

Licence: `src/LICENSE-ai-elements-vue`. The Geist font is under the SIL Open Font License.

## Checked

- `src/check/story.mjs`, 42 steps, in installed Chrome at 1440x900 and 390x844: the pass 1 story, then Board, Files (older version, comment, approve, ask for changes), Company, hire, install and allow a plugin, profile, Activity, edit instructions, plugin access, a broken AI key and its fix, theme, all settings sections, new project, first-time setup. No page errors and no network requests.
- `src/check/design.mjs`: every screen in both modes, 94 drawings: size, nothing cut off in a scroll box, no running animation, plain colours, and readable by the design tool's own reader.
- All screens at 1440x900 light and dark and 390x844 light, plus Company, Plugins and Settings at 768x1024 (`shots/`): no sideways scroll, no control under 44 px at 390.

## Not checked

- Safari, Firefox, real phones, screen readers. Contrast was calculated for the soft text only.
- A real import into the design tool. Only its page reader was run.
- Type checking (`vue-tsc`) was not run.
- The pairing code is a drawing, not a working code.
