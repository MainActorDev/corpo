# Round 004: the skill pages, two designs

Open `index.html`. The striped bar on top is not part of the app: it switches design, screen and theme. Every screen has an address, such as `#/a/list` or `#/b/import?theme=light`.

| | A, In Company | B, Library |
|---|---|---|
| Where | Second tab of Company | Its own place in the menu |
| How you work | A table, then a page for each skill, like the profile of an agent | One work space: list, text, agents side by side. Nothing opens a new page |
| Best at | Overview: who uses what, how often it was opened, what is broken | Going through many skills, and changing text and agents together |
| Weak at | Going from skill to skill takes a way back to the list | No table with files, use and last change. The text is narrower: 608 px at 1280, in A 783 px |
| Phone | Company, Skills, skill | Skills, skill, agents: one step more |

The writing form, the import check, the agent profile, Hire and the thread are the same in both.

**Picked: A, by the owner on 2026-12-31, with the proposals below.**

**Recommendation: A.** You learn it once, because agents and skills then work the same way, and the table shows what no agent uses. B pays off with dozens of skills that change often. Most parts are shared, so a later move from A to B keeps them.

## Proposals beyond the plan
1. A field that finds a skill by name or description.
2. The thread also says which skills are always in the instructions. They are never opened, so "none was opened" alone would mislead.
3. "It could have opened NAME" next to "No skill was opened".
4. An opened step says when the skill has a newer version now.
5. Download as a .zip file. The plan wants an unchanged way out but names no button.
6. A broken `corpo.json` does not block a skill: agents get the text without settings. A broken `SKILL.md` cannot be saved.
7. A skill can get a new name; its agents and versions stay. An import with a known name becomes its next version.
8. Remove: new tasks work without the skill, tasks that have started keep it.
9. Changes of switch, use and settings count for tasks that start after them, like the text.

Changed after the first real use (2026-12-31): the switches on the skill page are gone. An agent gets its skills on its own page, so that one place shows all it has.

Open for stage 2: how the values of the settings get into the text. The pages promise only that each agent has its own.

## Sample
One invented company on Wednesday, 30 December 2026. "Opened this week" is counted from its eight threads. Files, versions and sizes are counted from the texts. Both import buttons take the same sample folder.

## Build and check
`sh src/build.sh` needs the packages of `web/`. The sketch runs the real pages of `web/src` with a stand-in server (`src/server.ts`). `src/patches.mjs` lists each line it changes in them, and the build stops when one no longer fits.
`node src/check/screens.mjs`, `node src/check/story.mjs`, `node src/check/clicks.mjs 1440` (also `390`) use the installed Chrome.
