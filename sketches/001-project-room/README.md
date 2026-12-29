# Round 001: the project room

Two clickable sketches of the same project and the same data. Open the files directly in a browser.

| | A, channel | B, workbench |
|---|---|---|
| File | `a-channel/index.html` | `b-workbench/index.html` |
| Home | The project conversation | The thread that needs you |
| Left | Projects, then "Needs you", then threads | One list grouped by status, "Project chat" on top |
| Centre | The project stream with live thread posts | One thread at full width |
| Right | The opened thread, or a result in its place | The thread's result, or what it received and its limit |
| Under 1100 px | The thread opens as a sheet | The result opens as a sheet |
| Narrow | Projects and threads in a menu sheet (under 900 px) | List and thread are separate views with a back button (under 720 px) |
| Visible words at 1440x900 | 123 (174 with a thread open) | 110 (147 on the working thread) |

B has no project switcher. If B is picked, that needs a place.

## Build

```
MODULES=<node_modules with vue, vite, tailwindcss 4, reka-ui> BUILD=<scratch folder> sh src/build.sh
cd <scratch folder>
node src/check/shoot.mjs <this folder> <output folder>
node src/check/actions.mjs <this folder>
```

Nothing is installed. The build runs in the scratch folder and writes one HTML file per variant, with script, styles and font inside.

## Library components used

AI Elements Vue: conversation, message, prompt-input (with its command list as the agent picker), task, tool, confirmation, queue, artifact, sources, shimmer, loader.
Base: alert, avatar, badge, button, collapsible, command, input-group, progress, sheet, textarea, tooltip.

Colours are the tokens of the AI Elements Vue site, light and dark. Status icon colours and avatar tints are ones its components already use, except the Coordinator's dark tint, which is one step lighter.

## Changes to library code

- `ai`: type imports now point to `src/shims/ai.ts` (types only).
- `Conversation`: `vue-stick-to-bottom` and the markdown provider are gone. It is a plain scroll box that takes keyboard focus, can start at the top or the bottom, and has an `overlay` slot for the scroll button.
- `ConversationScrollButton`: reads its state from `src/shims/stick-to-bottom.ts`.
- `MessageResponse`: plain HTML slot, no markdown.
- `Shimmer`: CSS animation in place of `motion-v`.
- `prompt-input/context.ts`: a counter in place of `nanoid`.
- `PromptInputCommandList`: passes its slot on. The original drops it, so the list stays empty.
- Unused parts removed from the copies and their `index.ts` files: message branches, actions and toolbar, tool input and output, queue files and images, the unused prompt-input parts, the command dialog.
- `tailwindcss-animate` replaced by `tw-animate-css`.
- Site CSS: documentation-only rules left out, reduced-motion rule added, system font added as fallback.

Library licence: `src/LICENSE-ai-elements-vue`. The Geist font is under the SIL Open Font License.

## Checked

- Installed Chrome at 1440x900, 1280x800, 760x900 and 375x812 in light, and 1440x900 in dark, two states each (`shots/`): no sideways scroll, composer inside the window.
- `src/check/actions.mjs` passes for both: open every thread, open the comparison from the handoff and from the project chat, fold steps, tool and sources, preview and pick a direction, "Neither", "Give 10 more min", "Accept as is", send in a thread and in the project chat, `@` picker by keyboard, theme switch, sheets and back navigation at 760 and 375. A also: other projects.
- No page errors and no network requests in those runs.

## Not checked

- Safari, Firefox, real phones, screen readers, and measured colour contrast.
- Type checking (`vue-tsc`) was not run.

## Sample content

Times, the comparison text and the launch post examples are made up for the sketch or written from general knowledge. Nothing runs behind it: agents do not answer, and the minutes do not count up. The three source links open the real sites.
