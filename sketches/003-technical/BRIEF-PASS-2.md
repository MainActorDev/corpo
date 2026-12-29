# Round 003, pass 2: the technical look on every screen

The owner judged the two redrawn screens (project chat with a thread, agent profile): "looks good to me". They are the reference now. Don't redesign them; only the fixes below touch them.
Work on this folder's `src/`. `BRIEF.md` still holds: its look rules, "Keep", and "Avoid the costume" apply to every screen.
Effort limit: about 75 minutes. At the limit, hand over what works and list what is missing. Don't re-test finished parts.

## 1. Fixes to the approved screens
- Light mode: quiet terminal text measures 3.49:1 (foreground 85% at opacity 0.6). Make it at least 4.5:1.
- Line numbers and the `$` prompt (`text-foreground/45`) measure 2.9:1 light and 3.9:1 dark. Instruction file `---` and `-` marks measure 3.45:1 light. Bring all to at least 4.5:1 in both themes.
- Thread names in the sidebar are cut off, including the open one. Show them whole, on up to two lines, before anything is cut.
- The thread panel is dense. Keep every fact, but make the order of importance clear: state and current step first, counts quieter.

## 2. Redraw these screens
Not a recolour: each gets the layout and detail that suits the look. Each screen opens as an overview; detail is one click away.
- **Home:** keep the four KPIs (tasks done, landing progress, agent time, AI plan used) and "Needs you" as plain questions. Add live runs as compact rows: agent, task, run ID, current step, time against limit.
- **Other threads:** each thread that ran opens as a run with its own believable steps, using the same step parts. Not only the signup form thread. Threads that have not started say so.
- **Decision and Files:** documents keep their real, large previews. Add version, who made it, run ID and size. File list as a dense table with paths.
- **Board:** dense rows or slim cards with state, agent, run ID, time. No large empty columns.
- **Company:** departments and agents as a precise org list with model, current run and load. Fix the narrow columns at 768 px. **Hire:** shows the model, tools and permissions the new agent will get, and its instructions file.
- **Plugins and plugin detail:** version, publisher, requested permissions, tools it adds, which agents may use it. Installing gives no agent access; the owner chooses.
- **Activity:** an audit log. Dense rows with exact time, actor, action, target, run ID, result; filters; a row opens to its details.
- **Settings, all nine parts:** aligned rows, not plain lists. Models with ID, provider, connection state and last check. Secrets show name, scope, last used, never a value. Server shows version, uptime, disk, memory, backups.
- **Sign in, setup, new project, needs-you, more, search, notifications, empty and stopped states:** same type, spacing and marks.

## 3. Consistency
- Facts agree across screens: a run's ID, time, tokens and state are the same on Home, chat, board, agent, company and activity. Take them from the one store, never type them twice.
- Same thing, same look: one row style, one status style, one table style, one way to show a run ID (click copies it).
- Delete leftovers of the soft look: rounded pills, big radii, tinted panels, oversized padding, unused parts such as `RoleTile` if nothing uses them.
- Plain English for every question to the owner. Values that are guesses in the sample stay plausible; do not claim real provider data.

## 4. For the design tool
- `window.DESIGN` keeps its 47 ids and names, both themes. Every drawing on a page keeps `data-art`; role marks get `data-art="mark"` and `data-agent`. Main containers keep `data-name`.
- Colours in the output are plain hex or rgb. Avoid blur, blend and mask effects.
- Fonts used are only Geist and Geist Mono.

## Check, once
- `clicks.mjs`, `story.mjs` (updated where the layout changed, never made easier) at 1440x900 and 390x844; `design.mjs` in both themes.
- Contrast of all visible text by calculation, every route, both themes: at least 4.5:1. Wait for theme transitions to finish before measuring.
- Shots of every route: 1440x900 dark; the six busiest also 1440x900 light, 768x1024 dark and 390x844 dark. Look at every one yourself and fix what is cramped, dull, clipped, or still soft.

## Deliver
`index.html`, `src/`, `shots/`, updated `README.md`. No commits, no installs, no Docker.
