# Corpo

A company staffed by AI agents. You talk to it in one chat per project; agents pick up the work, hand it to each other and ask you when they need a decision.

**State:** early. You write in the project chat, a coordinator gives the work to the Researcher or the Product Manager, and they work with GLM-5.4 and a web search. The web app has sign-in, new projects, the project chat with its threads, the questions that wait for you, and settings for keys, limits, spend and web search access. A scripted demo shows how it runs, without a key. The plan is in `plans/`, the approved design in `sketches/003-technical/index.html`.

## Run it

Needs Node 24.24 or newer in the 24 line, and pnpm.

```sh
pnpm install
pnpm account:create   # asks for a name and a password, then sets up your authenticator app
pnpm start            # builds the web app and serves everything on http://127.0.0.1:4180
```

Open that address and sign in with your password and a code of the app. The name is only shown; you never type it. Then:

1. **Add your AI key** on the start page leads to Settings, Secrets. Paste a z.ai key there, and a Tavily key for web search. Each is tested at once.
2. **Projects, New project.** Write the goal and create it.
3. Write in the project chat what should happen first.

The account is made here and not on a web page, so nobody else can make one. `pnpm account:reset` gives it a new password, authenticator and backup codes, and ends every session. Stop the server before either command.

In a container, same address:

```sh
docker compose build
docker compose run --rm app node server/src/accounts/cli.ts create
docker compose up
```

## Keys and cost

The agents need two keys. You save them under Settings, Secrets. Corpo encrypts them in its database and never shows them again.

| Name | From | Used for |
|---|---|---|
| `zai` | z.ai, pay as you go. A Coding Plan key is not allowed for this | The model GLM-5.4 |
| `tavily` | Tavily. A search costs one credit | The web search of the Researcher |

At first a task may cost at most $1, and all work of a day at most $5. At a limit the work stops and asks you. Change the limits under Settings, Limits; see what was spent, and what is held for calls whose cost is not known, under Settings, AI models. A call that never reached the service costs nothing; one that was cut or timed out counts at its highest possible cost. Without the key `zai` every task ends with a question that says so.

`pnpm trial` gives ten fixed small tasks to the real model and tells for each whether it was done, what it cost and whether its links were opened. It costs at most $2, reads the keys from your data folder without changing it, and works in a new folder in `data-trial/`.

## Watch the demo

Two scripted agents write a comparison and a brief, and one asks you a question. A scripted coordinator answers in the project chat. No model is called, nothing is searched, nothing is paid and no request leaves your machine. Its key is an invented one, so do not type a real one there. It has its own data and its own account.

```sh
pnpm demo:account   # once
pnpm demo           # stop `pnpm start` first, or set another PORT; open http://127.0.0.1:4180 and sign in
pnpm demo:reset     # removes the demo data, its account included
```

## Settings

| Variable | Default | Does |
|---|---|---|
| `CORPO_ORIGIN` | `http://127.0.0.1:4180` | The address you type in the browser. Anything but this machine itself needs `https://`. Requests for another address are refused |
| `HOST`, `PORT` | `127.0.0.1`, `4180` | Where the server listens |
| `CORPO_DATA_DIR` | `data/` | Database and files. A relative path counts from this folder |
| `CORPO_KEY_FILE` | `master.key` in the data folder | The key that encrypts secrets in the database. **Keep a copy somewhere else:** without it the server does not start and a backup cannot be opened |
| `CORPO_TRUST_PROXY` | off | `1` believes the client address from the one proxy in front of the server |

## Work on it

| Command | Does |
|---|---|
| `pnpm dev:server`, `pnpm dev:web` | Server and web app with reload, in two terminals |
| `pnpm check` | Types, tests, web build and the leak scan |
| `pnpm e2e` | The web app in your installed Chrome, against real servers with their own data on free ports, and stand-ins for z.ai and Tavily. A run that is stopped leaves no server behind |
| `pnpm trial` | Ten tasks with the real model. Costs up to $2, see above |
| `pnpm check:leaks` | Looks for keys and personal paths in tracked files. Put private words, one per line, in `.leak-words` (never committed) to look for those too |

`server/` is the API and the agent runner; the types of every answer are in `server/src/api-types.ts`, the instructions of the first agents in `server/src/agents/`, the models with their prices in `server/src/models/catalog.ts`, the web search in `server/src/plugins/web/`. `web/` is the Vue app: `src/state/` talks to the server and keeps the pages up to date, `src/views/` are the pages, `src/shadcn-vue/` and `src/elements/` are copied library parts. `web/e2e/pairs/` takes pictures of the app next to the design.
