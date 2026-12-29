# Corpo

A company staffed by AI agents. You talk to it in one chat per project; agents pick up the work, hand it to each other and ask you when they need a decision.

**State:** early. You write in the project chat, a coordinator gives the work to the Researcher or the Product Manager, and they work with GLM-5.4 and a web search through your own SearXNG. The web app has sign-in, new projects, the project chat with its threads, the questions that wait for you, and settings for keys, limits, spend and web search. A scripted demo shows how it runs, without a key. The plan is in `plans/`, the approved design in `sketches/003-technical/index.html`.

## Run it

Needs Node 24.24 or newer in the 24 line, and pnpm.

```sh
pnpm install
pnpm account:create   # asks for a name and a password, then sets up your authenticator app
pnpm start            # builds the web app and serves everything on http://127.0.0.1:4180
```

Open that address and sign in with your password and a code of the app. The name is only shown; you never type it. Then:

1. **Add your AI key** on the start page leads to Settings, Secrets. Paste a z.ai key there. It is tested at once.
2. For web search, run a SearXNG, see [Web search](#web-search). It needs no key.
3. **Projects, New project.** Write the goal and create it.
4. Write in the project chat what should happen first.

The account is made here and not on a web page, so nobody else can make one. `pnpm account:reset` gives it a new password, authenticator and backup codes, and ends every session. Stop the server before either command.

In a container, same address:

```sh
docker compose build
docker compose run --rm app node server/src/accounts/cli.ts create
docker compose up       # Corpo and a SearXNG for web search; "docker compose up app" starts only Corpo
```

## Keys and cost

The agents need one key, `zai`. You save keys under Settings, Secrets. Corpo encrypts them in its database and never shows them again.

| Name | From | Used for |
|---|---|---|
| `zai` | z.ai, pay as you go. A Coding Plan key is not allowed for this | The model GLM-5.4 |
| `tavily` | Tavily. A search costs one credit | Web search, only when you choose Tavily as its search service |

At first a task may cost at most $1, and all work of a day at most $5. At a limit the work stops and asks you. Change the limits under Settings, Limits; see what was spent, and what is held for calls whose cost is not known, under Settings, AI models. A call that never reached the service costs nothing; one that was cut or timed out counts at its highest possible cost. Without the key `zai` every task ends with a question that says so.

## Web search

The Researcher finds pages through a search service. You choose it under Plugins, Web search, and a change counts from the next search.

- **SearXNG** is the usual choice: a search server that you run yourself, without a key and without cost. Corpo asks it at `http://127.0.0.1:18888` until you save another address. With `docker compose up` it runs next to Corpo and nothing has to be set.
- **Tavily** is the other choice: a service on the internet, with a key and one credit for each search. Whoever had a Tavily key saved before this choice existed goes on with Tavily.

**Where the search words go:** from Corpo to your SearXNG, and from there to Google. Your SearXNG is no wall between you and the search engine. With Tavily they go to Tavily. Corpo never sends them to the service that you did not choose, also when the chosen one fails.

To run SearXNG alone, with the settings of this repository:

```sh
docker run -d --name corpo-searxng --read-only --user 977:977 --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /tmp --tmpfs /var/cache/searxng:uid=977,gid=977 -e HOME=/tmp -e SEARXNG_SECRET="$(openssl rand -hex 32)" \
  -v "$PWD/searxng:/etc/searxng:ro" -p 127.0.0.1:18888:8080 \
  searxng/searxng@sha256:2c7656ab9a5f6d50783c9345174d126c070de859ac784045b603b90db7effcd0
```

A SearXNG that you already have works too. It must give JSON (`json` in `search.formats`) and have the engine `google cse`. **Save and test** on the page does one real search and says what is wrong. Corpo names the engine in each search and drops what others found, because the usual mix of SearXNG gave poor results. Google can block a SearXNG that asks too often; the page then says that the engine gives nothing.

The address can be `https://`, or `http://` for this machine, a private address or a name without a dot. Agents never see it. SearXNG is a program of its own under AGPL-3.0; Corpo only talks to it over HTTP.

## Try it with the real model

`pnpm trial` gives ten fixed small tasks to the real model and tells for each whether it was done, what it cost and whether its links were opened. It costs at most $2, searches through the service that you chose, reads the keys from your data folder without changing it, and works in a new folder in `data-trial/`.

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
| `CORPO_SEARXNG_URL` | `http://127.0.0.1:18888` | Where your SearXNG is, until you save an address on the page of Web search |
| `CORPO_SEARXNG_ENGINES` | `google cse` | The search engines that SearXNG is asked to use, with commas between them |
| `CORPO_TRUST_PROXY` | off | `1` believes the client address from the one proxy in front of the server |

## Work on it

| Command | Does |
|---|---|
| `pnpm dev:server`, `pnpm dev:web` | Server and web app with reload, in two terminals |
| `pnpm check` | Types, tests, web build and the leak scan |
| `pnpm e2e` | The web app in your installed Chrome, against real servers with their own data on free ports, and stand-ins for z.ai, Tavily and SearXNG. A run that is stopped leaves no server behind |
| `pnpm trial` | Ten tasks with the real model. Costs up to $2, see above |
| `pnpm check:leaks` | Looks for keys and personal paths in tracked files. Put private words, one per line, in `.leak-words` (never committed) to look for those too |

`server/` is the API and the agent runner; the types of every answer are in `server/src/api-types.ts`, the instructions of the first agents in `server/src/agents/`, the models with their prices in `server/src/models/catalog.ts`, the web search in `server/src/plugins/web/`. `web/` is the Vue app: `src/state/` talks to the server and keeps the pages up to date, `src/views/` are the pages, `src/shadcn-vue/` and `src/elements/` are copied library parts. `web/e2e/pairs/` takes pictures of the app next to the design.
