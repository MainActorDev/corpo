# Corpo

A company staffed by AI agents. You talk to it in one chat per project; agents pick up the work, hand it to each other and ask you when they need a decision.

**State:** early. You write in the project chat, a coordinator decides step by step who works next, the Researcher, the Product Manager, the Designer or several at once, and they work with the AI model that you choose and a web search through your own SearXNG. The web app has sign-in, new projects, the project chat with its threads, the questions that wait for you, a page where you compare the two directions of the Designer and pick one, the files of a project with all their versions, and settings for AI providers, keys, limits, spend and web search. A scripted demo shows how it runs, without a key. The plan is in `plans/`, the approved design in `sketches/003-technical/index.html`.

## Run it

Needs Node 24.24 or newer in the 24 line, and pnpm.

```sh
pnpm install
pnpm account:create   # asks for a name and a password, then sets up your authenticator app
pnpm start            # builds the web app and serves everything on http://127.0.0.1:4180
```

Open that address and sign in with your password and a code of the app. The name is only shown; you never type it. Then:

1. **Add an AI provider** on the start page leads to Settings, AI models. Choose the format, the service and a model, and paste your key. One tiny real call tests it at once. See [AI providers](#ai-providers).
2. For web search, run a SearXNG, see [Web search](#web-search). It needs no key.
3. **Projects, New project.** Write the goal and create it.
4. Write in the project chat what should happen first.

The account is made here and not on a web page, so nobody else can make one. `pnpm account:reset` gives it a new password, authenticator and backup codes, and ends every session. Stop the server before either command.

In a container, same address:

```sh
docker compose build
docker compose run --rm app node server/src/accounts/cli.ts create
docker compose up       # Corpo, its page camera and a SearXNG for web search; "docker compose up app" starts only Corpo
```

## AI providers

Corpo works with every service that speaks one of two formats, and you enter address, key and model yourself under Settings, AI models:

- **OpenAI format** (chat completions): OpenAI, z.ai, OpenRouter, DeepSeek, Ollama and most others. Corpo calls `<address>/chat/completions`.
- **Anthropic format** (messages): Anthropic, and services that copy it. Corpo calls `<address>/v1/messages`.

The form has ready-made choices for the services named here. Check the prices in it against the price list of the provider: they were read on 2026-12-30.

- **Address:** `https://`, or `http://` for this machine, a private address or a name without a dot. In a container `localhost` is the container itself, so use the private address of your machine for an Ollama there.
- **Key:** encrypted in the database, never shown again, and bound to its address and format. After a change of one of them you type it again. Leave it empty for a service that needs none.
- **Price:** either the price for a million tokens, or "No price for each call" for a plan or a local model. Without a price the cost shows as "not measured" and the money limits cannot stop the work. The time and token limits still do.
- **Test:** one tiny real call with one tool, and when that works a second one with a small picture. It costs a little. It also finds out how the service wants to be asked. A model that cannot use tools cannot be an agent.
- **Thinking in the Anthropic format** is switched off, because Corpo does not keep the thoughts that would have to be sent back. The newest Claude models cannot work without it, and the test says so. Claude Sonnet 5 and Claude Haiku 5.5 can.
- **Pictures:** the same test shows the model one small picture with three colours, a second tiny call. It says "no" only when the model says that it sees nothing, or when the service refuses the picture and takes the same question without it. Otherwise it is "not known yet", the page shows what came back, and the first real picture finds it out. The Designer needs a model that reads pictures to look at its own pages. With another one it still works, and the decision says that it could not look.
- **By agent:** one default model for all, and another one for each agent if you like. A change counts from the next model call.
- **Backup model:** none until you choose one. It goes on with a task when the first model has no credit, does not accept its key, is not known, is too busy or cannot be reached after the normal tries. The thread says so, and the task stays with it until it ends. When both cannot go on, Corpo asks you, and "Try again" goes back to the first one. New tasks leave out a model that failed for 5 minutes, or 30 minutes for credit and key. An agent can have another backup, or none, on its own page. A backup never helps against refused content or a limit. The limits count both models, so with an expensive backup a long task can stop and ask you.

Which account or plan you use is your choice, and so are its terms. z.ai does not allow its Coding Plan for this kind of use.

## Keys and cost

The keys of AI providers are under Settings, AI models. Settings, Secrets has the one other key:

| Name | From | Used for |
|---|---|---|
| `tavily` | Tavily. A search costs one credit | Web search, only when you choose Tavily as its search service |

Whoever saved a z.ai key before there were providers goes on with it: it is now the provider z.ai with the model GLM-5.4.

At first a task may cost at most $1, and all work of a day at most $5. At a limit the work stops and asks you. Change the limits under Settings, Limits; see what was spent, and what is held for calls whose cost is not known, under Settings, AI models. A call that never reached the service costs nothing; one that was cut or timed out counts at its highest possible cost. Without an AI provider every task ends with a question that says so.

## News feeds and the morning brief

The plugin News feeds reads RSS and Atom feeds, and no agent has it at first. To get a brief:

1. Under Plugins, open Morning brief and install it. It brings the skill morning-brief and a page to read the briefs.
2. On the page of an agent, switch on News feeds and Web search, and the skill morning-brief. Its settings hold the topics, the sources, the language and the length.
3. Set up the schedule that the plugin suggests, or ask for a brief in the project chat. It is saved in the folder `briefs` of the project.
4. Read it under Plugins, Morning brief, and mark what was useful.

Corpo reads only feeds that you named or that stand in the settings of a skill, and refuses a brief with a link that the task never saw. It remembers for each project what earlier briefs were offered, so a second brief on the same day has only what is newer. Only a schedule that you switched on starts a brief by itself.

## Plugins

A plugin is a folder with skills, a page of its own, tools for agents, or all of them. Corpo brings some itself: the folders in `plugins/` that stand in `plugins/catalogue.json` with their checksum. It refuses one whose files are different. To add one from somebody else, open Plugins, "Add a plugin", and choose its folder or a .zip file.

- **Before the install** you read what its page may see and change. Corpo checks that on every request. An update that asks for more waits for your yes.
- **Nobody checked a plugin from a file**, and its page says so. It waits for up to 7 days, and you can read the whole text of its skills before you install it or throw it away. It replaces a skill of yours only after a yes of its own, and it cannot take the name of a plugin that Corpo brings.
- **After the install** Corpo works with its own copy, so a changed folder changes nothing until you update. No agent gets anything by itself.
- **Its page is locked in.** It runs scripts, but it cannot use the network, read your session or open another page in its place. A link that Corpo did not give to it is shown to you first. The lock was tried in Chrome and in the engine of Safari. In Firefox these pages do not open yet.
- **Its tools run only in a locked container.** They need Docker. They see no file, no key and nothing of the internet except the addresses that you allowed, and an address that you allow can receive everything that the tool is given. The image for them is downloaded once, after your click. Without Docker the plugin installs all the same, and its skills and its page work.
- **An agent gets the tools only when you switch the plugin on** on the page of that agent. "Try it" on the page of the plugin shows whether they work.
- **Other programs, servers and hooks** in a plugin are never run.

[How to make a plugin](docs/plugins/README.md) has the fields, the rules and an example.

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

## How work is handed on

What you want is a **request**. It starts with your message in the project chat and holds everything that follows from it. The coordinator goes on with it one step at a time:

1. It reads your words and starts a **step**: one agent, or up to five at the same time when their work does not depend on each other. The same agent can work several times in one step. The chat says why, and who works next.
2. When all tasks of the step have ended, it gets one turn. It sees how each task ended and which files there are, and can read them.
3. Then it starts the next step, sends work back with notes, asks you, or tells you that the request is finished.

Only the coordinator starts agents. The others do their task and hand in their files.

- **Files:** an agent is given exactly the versions that the coordinator names. Two tasks of one step cannot save the same file.
- **When an agent needs you,** its step stays open. The other agents in it go on.
- **You write while a request is open:** the coordinator reads it at once, or right after the turn it is in. It says whether your words belong to the open request or start a new one.
- **You stop a task:** the coordinator is told and decides without it. You can also stop a whole request with everything that is open in it. An open request stands above the box where you write, with its button.
- **After eight decisions** in one request you are asked: go on with eight more, finish here, or stop. The limits for time, tokens and money count as before. Each turn of the coordinator is a small model call of its own.
- **Text from the web** keeps its mark on the way: on the turn that read it, on the instructions written after it, and on the files made from it. What a file says is information for the coordinator, never an order.

After an update from an older version, a chain of threads that was already planned goes on as planned. The coordinator gets one turn at its end. Its instructions are replaced by the new ones only when you never changed them.

## The Designer

Ask in the project chat for a design, best when there is a brief. The Designer draws two clearly different page directions, A and B, each as one HTML file. It looks at pictures of them, on a laptop and on a phone, fixes what is wrong, and asks you to pick.

- **Pick A or B:** the coordinator goes on with only that page. You can undo the pick until it has started the next step. If it is just deciding, that turn is cancelled.
- **Neither:** say what should be different. The Designer draws two new ones, with one more allowance of time, tokens and money. Earlier rounds stay on record.
- **Another pair later:** ask again in the project chat. The new pages are A and B too, as new versions of the same two files. The page you picked before stays saved, and so does your pick.
- **It repeats itself:** when the Designer tries to save the same direction five times in a row without looking at it, Corpo stops it and asks you.

It has no web search. Give it a model that reads pictures, under Settings, AI models. Its longest answer is 48,000 tokens, and Corpo sets aside the highest cost of a call before it starts. With an expensive model raise the money limit for a task, or its first call does not start.

### Page camera

The pictures come from a small program of its own: Chromium in a container, without network, without scripts, and without any data of Corpo except the pages it has to show. It needs Docker.

```sh
pnpm camera        # builds and starts it for the data folder in use; it starts again with Docker
pnpm camera:stop
```

With `docker compose up` it runs next to Corpo and nothing has to be done. Corpo never starts it by itself. When it does not run, the Designer asks you: start it and try again, go on without pictures, or stop. Waiting for it costs no time of the task.

Corpo and the camera share only two folders, `camera/in` and `camera/out` in the data folder. Chromium runs with its own sandbox inside the container; `camera/seccomp.json` is Docker's own profile plus the four system calls which that needs. Some Linux systems do not allow such a sandbox. The camera then says so in its log and takes no pictures. `CAMERA_NO_SANDBOX=1` runs it without that one wall; the container around it stays.

### How its pages are shown

A page that an AI wrote never becomes a part of Corpo. It is shown from a second address, by default `http://127.0.0.1:4181`, inside a frame of the app. The link works for ten minutes and for one version of one page.

- **A page can:** show its own text, styles, drawings, and pictures that are inside the file. Links to its own parts work.
- **A page cannot:** run scripts, load or send anything, submit a form, open a window, lead the app somewhere else, or read your session. No other website can show it in a frame.

The Designer is also refused when it tries to save a page with such things, so that what you see is what the page is. Every other file stays a download.

When the second address does not answer, the app says so and shows the pictures of the page camera instead, when there are some. A browser does not tell an app whether a frame of another address really shows its page. So Corpo adds one empty, hidden frame at the end of each page that it sends, and the app looks for it. The saved file stays as it is.

On a server give the second address a name of its own, such as `https://pages.corpo.example`, and lead it to port 4181.

## Try it with the real model

`pnpm trial` gives ten fixed small tasks to your default model and tells for each whether it was done, what it cost and whether its links were opened. It costs at most $2, or 2,000,000 tokens when the model has no price. It searches through the service that you chose, reads the model and the keys from your data folder without changing it, and works in a new folder in `data-trial/`.

## Watch the demo

Three scripted agents write a comparison and a brief and draw two pages. One asks you a question, and one asks you to pick. The pictures of the pages were taken before, so the demo needs no page camera. A scripted coordinator answers in the project chat: write "Compare two names" and two agents work at the same time. No model is called, nothing is searched, nothing is paid and no request leaves your machine. Its provider is an invented one, so do not type a real key there. It has its own data and its own account.

```sh
pnpm demo:account   # once
pnpm demo           # stop `pnpm start` first, or set another PORT; open http://127.0.0.1:4180 and sign in
pnpm demo:reset     # removes the demo data, its account included
```

## Settings

| Variable | Default | Does |
|---|---|---|
| `CORPO_ORIGIN` | `http://127.0.0.1:4180` | The address you type in the browser. Anything but this machine itself needs `https://`. Requests for another address are refused |
| `CORPO_PAGES_ORIGIN` | `http://127.0.0.1:4181` | The second address, which shows only the pages of the Designer. It must not be the address of the app |
| `HOST`, `PORT` | `127.0.0.1`, `4180` | Where the server listens |
| `CORPO_PAGES_PORT` | one above `PORT` | Where the second address listens |
| `CORPO_DATA_DIR` | `data/` | Database, files and the two folders of the page camera. A relative path counts from this folder |
| `CORPO_KEY_FILE` | `master.key` in the data folder | The key that encrypts secrets in the database. **Keep a copy somewhere else:** without it the server does not start and a backup cannot be opened |
| `CORPO_SEARXNG_URL` | `http://127.0.0.1:18888` | Where your SearXNG is, until you save an address on the page of Web search |
| `CORPO_SEARXNG_ENGINES` | `google cse` | The search engines that SearXNG is asked to use, with commas between them |
| `CORPO_TRUST_PROXY` | off | `1` believes the client address from the one proxy in front of the server |

## Work on it

| Command | Does |
|---|---|
| `pnpm dev:server`, `pnpm dev:web` | Server and web app with reload, in two terminals |
| `pnpm check` | Types, tests, web build and the leak scan |
| `pnpm e2e` | The web app in your installed Chrome, against real servers with their own data on free ports, and stand-ins for the AI providers, Tavily and SearXNG. A run that is stopped leaves no server behind |
| `pnpm trial` | Ten tasks with your default model. Costs up to $2, see above |
| `pnpm check:leaks` | Looks for keys and personal paths in tracked files. Put private words, one per line, in `.leak-words` (never committed) to look for those too |

`server/` is the API and the agent runner; the types of every answer are in `server/src/api-types.ts`, the instructions of the first agents in `server/src/agents/`, requests, steps and the turns of the coordinator in `server/src/engine/requests.ts` and `coordinator.ts`, the two formats and the saved providers in `server/src/models/`, the ready-made choices in `web/src/state/models.ts`, the web search in `server/src/plugins/web/`, the second address and the check of pages in `server/src/pages/`. `camera/` is the page camera. `web/` is the Vue app: `src/state/` talks to the server and keeps the pages up to date, `src/views/` are the pages, `src/shadcn-vue/` and `src/elements/` are copied library parts. `web/e2e/pairs/` takes pictures of the app next to the design.
