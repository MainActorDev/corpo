# Round 005: the brief and the schedule, two designs

Open `index.html`. The striped bar on top is not part of the app: it switches design, screen and theme. Every screen has an address, such as `#/a/home-late` or `#/b/schedule-paused?theme=light`.

| | A, Front page | B, Reading page |
|---|---|---|
| Where the brief is | The whole brief stands on Home | Home shows title, intro and the titles of the stories. "Read the brief" opens a page for it |
| Where the schedule is | A third tab of the project, "Schedules", with a page for each one | A panel beside the chat of the project, where a thread opens too |
| How you work | Open Corpo and read. Older briefs: one step back or forward in the bar over the brief, or its list | Open Corpo, one click, read. All briefs stand on the left the whole time |
| Best at | The daily habit: no click between you and the brief, and the marks are right there | Seeing at once what needs you and who works, and comparing older briefs |
| Weak at | Needs you, live runs and finished work stand below the brief, so you scroll to them. With two projects you see one brief at a time | One click more each day. The chat gets narrow while the panel is open: 427 px at 1280 |
| Phone | Home is long: the whole brief, then the rest | Home is short. The list of briefs opens from a button, the panel takes the whole screen |

Needs you, live runs, finished work, the plugin pages, and all that a schedule shows and asks are the same in both.

**Picked: A, by the owner on 2027-01-01, with one change:** the brief does not stand on Home. Home is for Corpo only, and the brief is the page of its plugin, in a submenu of Plugins. See section 10 of the plan.

**Recommendation: A.** The brief is for reading every morning, and in A nothing stands between you and it. The number in the menu still says at once that something needs you. A schedule is a thing with runs, costs and settings, and a page has room for that: in B the same content is one long column. Nearly all parts are shared, so the two can also be mixed: the brief of A with the panel of B, or the other way round.

Both designs work as they were described. Nothing in them had to change.

## Proposals beyond the task
1. "You marked it: Useful" stands above the title too, because the buttons stand at the end of the brief.
2. While there is no brief today, its place says why, and has the one button that helps: open the thread, answer, run now, or open the schedule. A link leads to the last brief.
3. A link of a story has the name of its site below the title. An address that does not start with http or https is shown as text and is no link.
4. With two projects, A has a switch over the brief, and B shows both short briefs side by side.
5. "Finished work" leaves out the runs that made a brief. They would fill the list with one line a day.
6. "Finished work" shows the newest five. The approved Home says "since your last visit", and Corpo does not know that time.
7. The highest cost of a month stands beside the switch for as long as the schedule is off, not only before the first time.
8. After the install, Corpo says what the chosen agent still lacks, such as "It may not use Web search yet".
9. The suggested schedule is not made at the install, because it needs a project and an agent. "Set it up" opens the usual form with everything filled in, and you save it.
10. A paused schedule counts in the number at Needs you.

Ideas that are not drawn: take a plugin out again; show the cost of a month in the form while you type; a button in a brief that asks the agent for more about one story.

## What the API does not have yet
1. **Plugins from a folder:** a list with what is installed and what is ready, publisher, version, what a plugin brings and needs, its suggested schedule, and the install itself. `src/missing.ts` has the types that the sketch uses.
2. **Which schedule makes briefs:** nothing says it. The sketch takes a schedule whose agent has the skill `morning-brief`, or whose instructions name it. A mark "made from this plugin" on the schedule would be certain.
3. **Needs you for a paused schedule:** `/api/questions` holds only questions of tasks. The sketch asks every project for its schedules.
4. **One answer for Home:** briefs, schedules, threads and files are asked for each project. That works, but it is four requests for each project.
5. **Why a schedule paused, as data:** `paused.why` is one sentence with days such as 2026-12-31. The sketch says it in its own words, and the table of runs shows the days.
6. **How late a brief started, for older ones:** it comes from the last 14 runs of the schedule. A brief before them cannot say it.
7. **Time of the last visit**, for "Finished since".

Agent, time, cost and thread of a brief are there already, in the task of its thread.

## Two small faults of the app, found with the longest texts
Both show when a panel is open beside the chat. `src/patches.mjs` has the change for each.
- The name of an agent with 60 letters and no space runs out of the chat (`AgentMessage.vue`).
- The marks of the agents in the bar are squeezed by a long project name (`ProjectView.vue`).

## Sample
One invented shop on Saturday, 2 January 2027, 07:30 in Jakarta. "Still being written" and "running now" stand at 06:03, "before 06:00" at 05:40 and "started late" at 08:30. Every time, cost and count comes from one list of runs in `src/data.ts`: the cost is the sum of the steps, the forecast is counted from the finished runs. Times are shown in the time zone of your browser, as in the app. A run that you start in the sketch goes on working and never ends.

## Build and check
`sh src/build.sh` needs the packages of `web/`. The sketch runs the real pages of `web/src` with a stand-in server (`src/server.ts`), which answers with the types of `server/src/api-types.ts`. `src/patches.mjs` lists each line it changes in them, and the build stops when one no longer fits.

All checks use the installed Chrome:
- `node src/check/screens.mjs`: every screen at 1440, 1280, 768 and 390, dark and light
- `node src/check/clicks.mjs`: marks, older briefs, schedules, install, the way back, and the focus after each step
- `node src/check/dead.mjs 1440` (also `390`): uses every control of every screen once
