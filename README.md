# Corpo

A company staffed by AI agents. You talk to it in one chat per project; agents pick up the work, hand it to each other and ask you when they need a decision.

**State:** early. The project base exists; no agents yet. The plan is in `plans/`, the approved design in `sketches/003-technical/index.html`.

## Run it

Needs Node 24.24 or newer in the 24 line, and pnpm.

```sh
pnpm install
pnpm start        # builds the web app and serves everything on http://127.0.0.1:4180
```

In a container: `docker compose up --build`, same address.

## Work on it

| Command | Does |
|---|---|
| `pnpm dev:server`, `pnpm dev:web` | Server and web app with reload, in two terminals |
| `pnpm check` | Types, tests, web build and the leak scan |
| `pnpm check:leaks` | Looks for keys and personal paths in tracked files. Put private words, one per line, in `.leak-words` (never committed) to look for those too |

`server/` is the API and later the agent runner. `web/` is the Vue app.
