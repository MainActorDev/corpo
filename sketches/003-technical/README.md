# Round 003: the technical version

Every screen in the technical look. Pass 1 drew the project chat with a thread and the agent profile; pass 2 carried that look through the rest. Open `index.html`; it starts dark, and the account menu switches the theme. Sign in with `steward`, then `246810`.

| Screen | Address |
|---|---|
| Home, Needs you | `#/home`, `#/needs` |
| Project chat, a thread | `#/projects/landing`, `#/projects/landing/form` |
| Decision, board, files | `#/projects/landing/decide`, `/board`, `/files` |
| Company, agent, hire | `#/company`, `#/company/engineer`, `#/company/hire` |
| Plugins, one plugin | `#/plugins`, `#/plugins/video-cutter` |
| Activity | `#/activity` |
| Settings | `#/settings/models` and seven more |
| Start | `#/signin`, `#/setup`, `#/projects/new` |

## What pass 2 changed

- **Approved screens, fixes only.** Quiet code and terminal text, line numbers and `$` are readable in both themes. Thread names in the sidebar take two lines. The thread panel starts with the current step and the time; run ID, model and counts are smaller around it.
- **Home.** Four numbers in one strip, the open questions with their real pages, live runs as rows with the current step and time against limit, finished work as rows with files.
- **Threads.** All eleven threads that ran open as runs with their own steps. The two that wait say what they wait for and what they will do.
- **Board.** Open work in three even columns, finished work in one table.
- **Activity.** An audit log: exact time, who, action, target, run ID, result. Filters by kind and by who. A row opens to its details.
- **Company.** One table by department with run, model, tools, time used today and tokens, and below it when each agent worked today. **Hire** writes the instructions file and shows the tools and permissions that come with the chosen plugins.
- **Plugins.** Version, publisher, tools, requested access, who may use it, where it runs. Installing gives no agent access.
- **Decision and Files.** Large real pages with path, version, length and size. Files are a table with a preview beside it.
- **Settings.** Aligned rows and tables. Models with ID, provider, state and last check; secrets with scope and last use, never a value; server with version, uptime, load and backups.
- **Sign in, setup, new project.** The right side shows what is really there: the health answer of the server, or the file your answers are written to.

## Where the facts come from

- `src/state/run.ts` has the ID, start and used seconds of each run. `src/state/scripts.ts` has the steps of ten runs, second by second; the signup form keeps its own in `run.ts`. Everything else (tokens, tool calls, failures, context, clock times in Activity) is counted from those.
- `src/state/content.ts` has the text of the delivered files. Lines and sizes are counted from it. Only the two drawn pages have their length noted by hand.
- Token counts of the ten other runs differ from pass 1, because they are now counted from steps.
- Written by hand and only plausible: web pages the agents read (made-up sites end in `.example`), plugin publishers and sizes, server load, backups, older runs. Lines quoted from the three real tools are short summaries nobody checked against their sites.

## One look

`style.css` has the one table style (`.rows`) and link style (`.open`). `StatusLabel` draws every state, `RunId` every run ID (a click copies it), `Head` the line above a list, `SettingRow` every setting, `ToolRules` every permission list, `TextFile` every file shown as text. Removed: portraits' leftovers, `AgentDesk`, `RoleTile`, `ThreadTalk`, and the library parts queue, task, sources, checkpoint and web-preview.

Library parts and the changes to them are as in pass 1: terminal, stack-trace, code-block, commit, file-tree, test-results, context, reasoning, environment-variables, tool, conversation, message, prompt-input, confirmation, artifact.

## Build and check

```
MODULES=<node_modules with vue, vue-router, vite, tailwindcss 4, reka-ui> BUILD=<scratch folder> sh src/build.sh
cd <scratch folder>
node src/check/clicks.mjs <index.html>
node src/check/story.mjs <index.html> 1440x900
node src/check/design.mjs <index.html> -
node src/check/contrast.mjs <index.html>
sh src/check/shots.sh <index.html> <shots folder>
```

## Checked

In installed Chrome, on the delivered `index.html`:

- `clicks.mjs` at 1440x900 and 390x844, now also: six other threads open as runs, a waiting thread says so, one run shows the same time and tokens on thread, board, agent and Activity, filters, hiring.
- `story.mjs` at both sizes. Two selectors follow the new layout (the view switch, and the first of several failed steps).
- `design.mjs`: 47 screens in both themes.
- `contrast.mjs`: 56 routes, both themes, both widths, every step opened. Lowest 4.64:1. Text inside the Designer's two drawn pages and disabled controls are left out.
- `look.mjs` on all pictures in `shots/`: no sideways scroll, no text under 12 px, no target under 44 px at 390. It lists two things past the right edge at 390, both on purpose: the second design on Home (a row you swipe) and long terminal lines on the Board (cut, the thread has them whole).

## Not checked

- At 390, only six screens have final pictures. The others were measured there before the last edits; at 768, twelve screens were.
- Safari, Firefox, real phones, screen readers, type checking (`vue-tsc`), and the design tool's own reader.
- The threads "Write the launch post", "Build the page" and the second round of designs have steps, but were only run by the clock test that starts the launch post, not looked at step by step.
