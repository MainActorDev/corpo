# Full product mockup: brainstorm

- Status: owner added phone apps and a VPS and asked for no other change; pass 1 approved; pass 2 (remaining screens) drawn and stored in FigCraft (project `ai-company`, 47 screens, light and dark), waiting for the owner's verdict; the plan follows
- Builds on: `20261228T062326Z-ai-company-platform.md` (concept) and `sketches/001-project-room/a-channel` (picked direction)

## Owner's words (2026-12-29)

- "How about you create the full design mockup. Because I don't like 'how simple' it is now. I'd pick A for the direction."
- "The full feature mockup, such as login, settings, chats, and so on."
- "You can brainstorm first"
- On the first screens (sketches/002): "show clear KPI or stats in Homepage". Added.
- "yes. don't forget to use Figcraft to store the design": the look is approved for the whole product, and the finished design goes into FigCraft as its master file.

- On the full mockup: "it bothers me that it looks less technical". Asked whether it hides technical detail or looks too soft: "both". Two screens are being redrawn in `sketches/003-technical/`; round 002 and its FigCraft file stay unchanged until he has judged them.
- On the two technical screens: "looks good to me". The technical look replaces the soft one; every screen is redrawn in `sketches/003-technical/` and FigCraft (project `ai-company`) holds that version. He has judged only the first two screens so far.
- On the rest of the screens: "yes" (2026-12-29). The whole web design is approved, and the plan was requested with it: `plans/20261228T062326Z-ai-company-platform-plan.md`.

## What "too simple" probably means (my reading, not confirmed)

1. Too little product: one screen, with no company, departments, plugins or settings.
2. Too plain: initials for faces, an empty lower sidebar, small previews, everything the same weight.

The mockup should fix both. Richer means more real content, depth and working detail, not more boxes or longer text.

## Screens (14)

| Area | Screen | What it must show |
|---|---|---|
| Get in | 1. Sign in | Password sign-in, wrong password, reset |
| Get in | 2. First-time setup | Name the company, connect an AI model, choose departments and first agents, start a project |
| Daily | 3. Home | What needs you, who is working now, what finished since your last visit |
| Project | 4. New project | Goal, agents, limits |
| Project | 5. Chat with threads | Direction A: mentions, attachments, live steps, handoffs, decisions, stop, more time |
| Project | 6. Board | The same threads as tasks by status, with what waits on what |
| Project | 7. Files and results | Finished work, versions, large preview, comments, approve |
| Company | 8. Departments | Departments and their agents, who is busy |
| Company | 9. Agent profile | Role, instructions, plugins and permissions, limits, past work |
| Company | 10. Hire an agent | Pick a role or write one, choose plugins and limits, approve |
| Plugins | 11. Plugin library | Search, installed, by department |
| Plugins | 12. Plugin page | What it does, what it can access, which agents may use it |
| Control | 13. Activity and usage | What every agent did, time and cost by project and agent |
| Control | 14. Settings | Profile, company, AI models, limits, notifications, secrets, appearance, backup |

Everywhere: search with a keyboard shortcut, notifications, light and dark, phone layout.

## Navigation

A slim icon bar on the far left (Home, Projects, Company, Plugins, Activity, Settings), then the project sidebar, chat and thread panel from A.

## Main flow the mockup must play through

Sign in -> Home -> project chat -> ask for work -> threads open -> handoff arrives -> pick a direction -> approve the result -> see it in Files -> hire an agent -> install a plugin and allow that agent to use it.

## Hard states

Agent stopped at its limit, work resumed after a restart, AI model disconnected, plugin asks for new access, empty new project, very long thread, 40 or more threads.

## Making it richer

- AI Elements Vue stays the base (the owner's choice).
- Each agent gets a distinct portrait and shows what it is doing now.
- Results appear as large real previews: page, document, table.
- Decisions get their own large side-by-side view instead of tiny thumbnails.
- One strong action per area; quieter buttons elsewhere.

## Boundaries

- The mockup shows the full product. The accepted first version stays small: one project chat, three agents, one plugin. The plan will mark which screens are in it.
- Left out: billing, public plugin store, inviting other people.

## Way of working

Draw Home and the project chat first, check them for finish, then the remaining screens in the same style, joined into one clickable mockup.

## Phone apps and VPS (C15)

"Also, I plan to make mobile apps out of this. And put the project in a VPS server"

Effect on the design (my proposals):
- One server does the work; the web app and phone apps are clients of the same API. Agents keep working when every client is closed.
- Phone apps focus on Needs you, approvals, chat and results. They get their own design round after the web look is approved. Until then the web app works on phones.
- Settings gain: signed-in devices, two-step sign-in, connect a phone, push notifications, server health, updates and backups.
- The app is reachable from the internet, so HTTPS, strong sign-in, encrypted secrets, off-server backups and isolation of agent commands are part of the first plan, not later work.

Open for the plan, not for the mockup: VPS provider and size, native or cross-platform phone apps, iPhone or Android first.
