# Round 002: full product mockup, pass 1

Pass 1 goal: the app shell plus four finished screens: Sign in, Home, Project chat with threads, and the large Decision view. Later passes add the other screens to the same app, so build it as one app with routes, shared state and shared parts.
Effort limit: about 45 minutes. At the limit, hand over what works and list what is missing. Don't keep re-testing finished parts.

## Owner's words
- "I'd pick A for the direction" (`../001-project-room/a-channel`), but "I don't like 'how simple' it is now".
- "The full feature mockup, such as login, settings, chats, and so on."
- "I plan to make mobile apps out of this. And put the project in a VPS server."
- Look: "Use this https://www.ai-elements-vue.com". Keep the library's tokens and components. Don't invent a theme or metaphor.
- An earlier page was "super and really ugly and lame": rows of equal bordered text boxes. He also dislikes screens "full of texts".

## What richer means here
- Real depth: larger previews of real work, live activity, clear levels of importance, well-made details (hover, focus, open/close, streaming, empty places filled with something useful).
- NOT more boxes, longer text, gradients, glow or decoration.
- Agents feel like a team. Each has a distinct portrait drawn as inline SVG in ONE consistent, simple style, readable at 24 px and good at 64 px, plus what it is doing now. If the portraits look amateur, use well-made abstract role marks instead and say so. No plain initials.
- One strong button per area; the rest quieter. Blue means "act here", nothing else.

## Build
- Start from `../001-project-room/src` (read-only): its components, shims, styles and build script already work. Copy into `src/` here. Library source, read-only: `~/.hermes/cache/scratch/aico-refs/aev`.
- Symlink node_modules from `../steward/console/web/node_modules` into the scratch build folder. NEVER run npm/pnpm/npx install and never write in the steward folder.
- Output: ONE self-contained `index.html` with hash routes, no network requests.

## Shell
- Slim icon bar on the far left with labels or tooltips: Home, Projects, Company, Plugins, Activity, Settings; the owner's account at the bottom. Then the project sidebar, chat and thread panel from A.
- Routes not built in pass 1 show one tidy line, "Coming in the next pass", never a dead button.
- Search with Cmd/Ctrl+K over threads, agents and results (working on the sample data). Notifications panel. Light and dark.

## Screens
1. **Sign in.** The app runs on the owner's own server and is reached from the internet: password, then a two-step code; wrong-password message; reset link. Show the server's name. It should look finished, not a lone box on white.
2. **Home.** First what needs the owner (2 items, plain questions with actions), then who is working now (live, with time used against the limit), then what finished since the last visit, shown as large real previews. Must not be a grid of number cards.
3. **Project chat with threads.** Direction A improved: mentions, attachments, live steps that visibly progress, handoff rows, results as real previews, stop, more time, decisions. Thread panel on the right. A long history (at least 20 earlier messages) and 12 threads, with filter by status. Same decision must not repeat in full in every column: full in the thread, one compact line elsewhere.
4. **Decision view.** Two directions side by side, large, switchable to full size, with Pick A, Pick B and "Neither, give feedback".

## Fix these faults of round 001
- Tiny decision previews; too many blue buttons; composer 7 px off the feed column; heavy scrollbar; first message cut by the header at rest.
- "6 of 15 min" reads as progress. Write "6 min used, 15 min limit" and never draw it like work completed.
- "Neither" didn't say what happens next.

## Story and data
Company "Steward Labs" (sample name), project "Steward landing page". Reuse the story, agents and thread states from `../001-project-room/BRIEF.md`. Departments: Research, Product, Design, Engineering, Marketing. Agents: Researcher, Product Manager, Designer, Frontend Engineer, Marketing Writer. The Coordinator only routes messages. No human names.

## Ready for phone apps and a server
- Native phone apps come later as their own design round. In this round the web app must work well at 390 px: bottom bar with Home, Projects, Needs you, More; threads open full screen; decisions swipe or switch between A and B; touch targets at least 44 px.
- Never rely on hover for an action. Keep state and sample data in one module, apart from the views.
- Show connection honestly: a small "Server connected" state, and a "Reconnecting" state that can be triggered from the account menu for the demo.

## Rules
- Lean, plain English. Status is icon plus word. No emoji, exclamation marks or gradients.
- Everything that looks clickable works. Visible keyboard focus. No sideways scroll.
- No employer names and no absolute paths in committed files.

## Check, once
Playwright with the installed Chrome: 1440x900, 1280x800, 768x1024, 390x844 light, plus 1440 and 390 dark. Look at every screenshot yourself. Before finishing, ask vision what looks plain, unfinished, cramped or like equal boxes, and fix the real points. Run the story: sign in -> Home -> chat -> send a message -> open a thread -> decide -> Home updates. Record page errors.

## Deliver
`index.html`, `src/`, `shots/`, `README.md` (build, structure, how to add a route, shared state and parts, library changes, checked, not checked). No commits.
