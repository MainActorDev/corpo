# Round 002, pass 2: the remaining screens

The owner approved the look of pass 1 ("yes"). Read `BRIEF.md` (owner's words, rules, story) and `README.md` first. Extend the same app in `src/`: same shell, tokens, parts and portraits. Do not restyle approved screens beyond the two fixes below.
Effort limit: about 75 minutes. At the limit, hand over what works and list what is missing. Don't keep re-testing finished parts.

## Two fixes to approved screens
1. **Project chat:** it is the plainest screen and the open thread panel is crowded. Give messages and thread posts a clearer rhythm and larger result previews, use the wide empty space better, and give the thread panel more room (less stacked before the decision). Keep the layout: sidebar, chat, thread on the right.
2. **Home, "3 of 5 launch posts found":** a stranger read the five tiles as playback controls. Make them clearly "examples found so far" (name or source on each) and label the two missing ones.
Home's stats row stays as it is.

Contrast: small soft text on the light grey surface measures 4.34:1 and needs 4.5. Darken the soft text slightly in light mode (at least 4.5 on both white and `--muted`) and list the change in the README.

## New screens
| Route | Screen | Must show |
|---|---|---|
| `#/setup` | First-time setup, 4 short steps | Name the company; connect an AI model (provider, key field, test connection with success and failure); choose departments and first agents; start a first project |
| `#/projects/new` | New project | Goal in plain words, agents, time limit per task; creates a project that opens empty with a useful first step |
| `#/projects/landing/board` | Board | The same threads by status, and what each waiting task waits for. Reached from a Chat / Board / Files switch in the project |
| `#/projects/landing/files` | Files and results | Finished work as large previews, versions, comments, approve or ask for changes |
| `#/company` | Departments | Five departments with their agents, who is busy and with what. Not a grid of equal boxes |
| `#/company/:agent` | Agent profile | Large portrait, role, instructions (editable), plugins and what each may do, limits, past work, current work |
| `#/company/hire` | Hire an agent | Pick a ready role or write one; department, plugins, limits; review and approve; the new agent appears in Company with its own portrait |
| `#/plugins` | Plugin library | Search, installed and available, by department, at least 16 plugins |
| `#/plugins/:id` | Plugin page | What it does, what it can access in plain words, which agents may use it, install, remove. One plugin asks for new access and waits for the owner |
| `#/activity` | Activity and usage | What each agent did, newest first, with filters; agent time and AI plan use by agent and project over time; one failed step and one recovery after a restart |
| `#/settings/:section` | Settings | Profile and sign-in (two-step sign-in, signed-in devices, connect a phone with a code), Company, AI models (one connected, one disconnected with a fix), Limits, Notifications, Secrets (names only, never values), Appearance, Server (health, version, update, backups with last and next time) |

Installing a plugin gives no agent access to it: the owner then chooses which agents may use it. Say so in few words at that moment.
Home's stats, Company, Activity and Board must read from the same state, so numbers agree.

## Story that must work from start to end
Sign in -> Home -> chat -> decide -> Files, approve the comparison -> Company, hire a "Video Editor" -> Plugins, install one, allow the new agent -> its profile shows the plugin -> Activity shows these events.
Also: Board card opens its thread; disconnected AI model gets fixed in Settings; theme switch in Settings works.

## Design rules on top of BRIEF.md
- Settings, library and activity may be denser, but keep one clear focus per screen. Lists use rows and space; avoid walls of bordered cards.
- Plugin icons: simple original marks in one style, no company logos.
- Stats and charts: neutral colours, one graphic, one number, few words.
- Phone: everything reachable from More or the bottom bar, targets at least 44 px, details open full screen.
- Lean, plain English. No emoji, exclamation marks or gradients.

## Prepare for the design file (required)
The approved design moves into a design tool that reads the page. Offer `window.DESIGN`:
- `flow`: `[[group title, [[screen id, screen name], ...]], ...]`: every screen, in story order, plus important states (decision made, stopped at limit, reconnecting, empty project, AI model disconnected, plugin asks for access). Desktop screens 1440 wide; add groups for the phone versions (390 wide) of Sign in, Home, Project chat, Thread, Decision, Needs you, Company, Plugins, Settings, Activity.
- `modes`: `['light','dark']`
- `tokens`: the names of the colour custom properties, without dashes. Their values must be complete CSS colours (`hsl(...)`, `#...`), so add a second set of properties such as `--c-background: hsl(var(--background))` if needed, and check that `getComputedStyle` returns a resolved colour for each.
- `render(id, mode)`: draws that screen finished, synchronously or as fast as Vue allows, with animation, typing and the sample clock frozen and sample data reset, and returns its root element. The element has its exact design size: 1440x900 or 390x844, or taller when the content is longer, with nothing cut off by an inner scroll box.
- Give main containers a `data-name` with a plain layer name. Clickable things that lead to another screen carry `data-go="<screen id>"`.
Reading rules: `(local design catalog) tools/figcraft/walk.js`, `record.js` and `extract.py` (read-only). Avoid drawing methods they can't read (video, embedded frames, CSS masks, complex background images).

## Check, once
Extend `src/check/story.mjs` with the new story and run it at 1440x900 and 390x844. Shoot each new screen at 1440x900 light and dark and 390x844 light, plus 768x1024 light for Company, Plugins and Settings. Look at every screenshot yourself and fix what looks plain, cramped, clipped or like equal boxes. Call `DESIGN.render` for every id in both modes and check size and errors.

## Deliver
Updated `index.html`, `src/`, `shots/`, `README.md`. No commits, no employer names, no absolute paths in committed files.
