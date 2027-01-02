/** Every change to the database layout, in order. Never edit one that has been released: add the next. */
export const MIGRATIONS: readonly string[] = [
  `
  create table project(
    id text primary key, name text not null, created_at integer not null
  ) strict;

  create table thread(
    id text primary key, project_id text not null references project(id), title text not null, created_at integer not null
  ) strict;

  create table agent(
    id text primary key, name text not null, prompt text not null, model text not null,
    max_output_tokens integer, created_at integer not null
  ) strict;

  -- The limits belong to the task: a question or a restart in between must not hand out a fresh allowance.
  create table task(
    id text primary key, project_id text not null references project(id),
    thread_id text not null unique references thread(id), agent_id text not null references agent(id),
    title text not null, instructions text not null,
    state text not null check(state in ('waiting','queued','working','needs_you','stopped','done')),
    limit_ms integer not null, limit_tokens integer not null, limit_micros integer not null,
    created_at integer not null, updated_at integer not null
  ) strict;

  -- claims counts every claim and tells an old attempt from the current one.
  -- stalled_starts counts the starts since the last newly saved step.
  create table run(
    id text primary key, task_id text not null references task(id),
    state text not null check(state in ('queued','working','asked','stopped','done')),
    boot_id text, claims integer not null default 0, stalled_starts integer not null default 0,
    used_ms integer not null default 0, marked_at integer,
    queued_at integer not null, started_at integer, ended_at integer
  ) strict;
  create unique index run_one_open on run(task_id) where state in ('queued','working');
  create index run_state on run(state, queued_at);

  create table message(
    task_id text not null references task(id), seq integer not null, run_id text not null references run(id),
    kind text not null check(kind in ('opening','continue','nudge','model','tool','repair','owner','answer')),
    body text not null, created_at integer not null, primary key(task_id, seq)
  ) strict;

  -- An owner's message to an agent has task_id set; delivered_seq is the message it became.
  create table post(
    id text primary key, thread_id text not null references thread(id),
    author text not null check(author in ('owner','agent')), agent_id text references agent(id),
    text text not null, created_at integer not null,
    task_id text references task(id), delivered_seq integer,
    check((author = 'agent') = (agent_id is not null))
  ) strict;
  create index post_thread on post(thread_id, created_at);
  create index post_pending on post(task_id) where delivered_seq is null;

  create table effect(
    run_id text not null references run(id), call_id text not null, result text not null,
    created_at integer not null, primary key(run_id, call_id)
  ) strict;

  create table file(
    id text primary key, project_id text not null references project(id), path text not null, unique(project_id, path)
  ) strict;
  create table file_version(
    id text primary key, file_id text not null references file(id), version integer not null,
    sha256 text not null, size integer not null, task_id text not null references task(id),
    run_id text not null references run(id), created_at integer not null, unique(file_id, version)
  ) strict;
  create index file_version_sha on file_version(sha256);
  create index file_version_task on file_version(task_id);

  -- A row without a file version says "this task waits for that task"; arrived_at is set at the handoff,
  -- which also adds one row for each file version handed over.
  create table task_input(
    task_id text not null references task(id), from_task_id text not null references task(id),
    file_version_id text references file_version(id), arrived_at integer
  ) strict;
  create unique index task_input_need on task_input(task_id, from_task_id) where file_version_id is null;
  create unique index task_input_file on task_input(task_id, from_task_id, file_version_id) where file_version_id is not null;
  create index task_input_from on task_input(from_task_id);

  create table question(
    id text primary key, task_id text not null references task(id), run_id text not null references run(id),
    kind text not null check(kind in ('agent','engine')), reason text not null, text text not null,
    choices text not null, detail text not null, created_at integer not null, answer text, closed_at integer
  ) strict;
  create unique index question_one_open on question(task_id) where closed_at is null;

  -- micros is what counts against the limits: the reservation first, the real cost once the answer is in.
  create table spend(
    id integer primary key, run_id text not null references run(id), task_id text not null references task(id),
    model text not null, day text not null, state text not null check(state in ('open','settled','kept')),
    micros integer not null check(micros >= 0), tokens integer not null check(tokens >= 0),
    reserved_micros integer not null, tokens_in integer, tokens_cached integer, tokens_out integer,
    created_at integer not null, closed_at integer
  ) strict;
  create index spend_day on spend(day);
  create index spend_task on spend(task_id);

  create table event(
    id integer primary key autoincrement, at integer not null, type text not null,
    project_id text, task_id text, run_id text, data text not null
  ) strict;
  create index event_run on event(run_id, type);

  create table setting(key text primary key, value text not null) strict;
  `,
  `
  -- Every project has one chat of its own: a thread without a task.
  alter table project add column chat_thread_id text references thread(id);
  insert into thread(id,project_id,title,created_at) select 'chat-' || id, id, 'Project chat', created_at from project;
  update project set chat_thread_id = 'chat-' || id;

  -- For the list of steps. failed: this tool result is an error. after_seq: the last message when the model was called;
  -- message_seq: the message its answer became, empty when no answer was saved.
  alter table message add column failed integer not null default 0;
  alter table spend add column after_seq integer;
  alter table spend add column message_seq integer;

  -- last_step is the time step of the last authenticator code that was used, so no code works twice.
  create table account(
    id integer primary key check(id = 1), name text not null, password_hash text not null, totp_key text not null,
    last_step integer not null, created_at integer not null, updated_at integer not null
  ) strict;
  create table backup_code(hash text primary key, used_at integer) strict;
  create table session(
    id text primary key, token_hash text not null unique, device text not null,
    created_at integer not null, last_seen_at integer not null, expires_at integer not null
  ) strict;
  create table sign_in_failure(id integer primary key, address text not null, at integer not null) strict;
  create index sign_in_failure_at on sign_in_failure(at);

  -- What the owner's browser sent, so that the same request sent twice has its effect once.
  create table request(id text primary key, what text not null, answer text not null, created_at integer not null) strict;
  create index request_at on request(created_at);
  `,
  `
  alter table project add column goal text not null default '';

  -- about: one line for the coordinator. builtin: the name of an agent that Corpo made itself, so it is made only once.
  alter table agent add column about text not null default '';
  alter table agent add column builtin text;
  create unique index agent_builtin on agent(builtin);

  -- routing: the coordinator reads new posts of the project chat. Its thread is hidden: no list shows it.
  -- opened_by: the routing task that opened this one. untrusted: this task has read text from outside.
  alter table thread add column hidden integer not null default 0;
  alter table task add column routing integer not null default 0;
  alter table task add column opened_by text references task(id);
  alter table task add column untrusted integer not null default 0;
  create unique index task_one_routing on task(project_id) where routing=1 and state not in ('done','stopped');

  -- unrouted: an owner's post in the project chat that the next routing task takes. about_task_id: the finished task this post tells of.
  alter table post add column unrouted integer not null default 0;
  alter table post add column about_task_id text references task(id);
  alter table file_version add column untrusted integer not null default 0;

  -- refused: the status of a call that the service turned down, which costs nothing. finish: why the answer ended.
  -- start_hash and start_count name the messages of this call, so that the next call can see whether they are unchanged.
  alter table spend add column refused integer;
  alter table spend add column finish text;
  alter table spend add column start_hash text;
  alter table spend add column start_count integer;

  create table secret(
    name text primary key, sealed text not null, added_at integer not null, last_used_at integer,
    tested_at integer, test_result text
  ) strict;

  create table plugin_access(
    plugin text not null, agent_id text not null references agent(id), granted_at integer not null, primary key(plugin, agent_id)
  ) strict;

  -- One row for each search and each page, made before the request goes out. credits: the highest possible number first.
  create table web_call(
    id integer primary key, task_id text not null references task(id), run_id text not null references run(id), call_id text not null,
    kind text not null check(kind in ('search','read')), day text not null, credits integer not null default 0,
    url text, final_url text, state text not null check(state in ('open','ok','failed')), created_at integer not null, closed_at integer
  ) strict;
  create index web_call_task on web_call(task_id, kind);
  create index web_call_day on web_call(day);
  -- The addresses a task may open, besides those in the owner's own words.
  create table web_address(task_id text not null references task(id), url text not null, primary key(task_id, url)) strict;
  `,
  `
  -- The search service that the owner chose. Whoever saved a Tavily key before goes on with Tavily.
  -- address: of his SearXNG. While it is empty, the start value of this server counts. tested_address: the one that was tested.
  create table search_service(
    id integer primary key check(id = 1), service text not null check(service in ('searxng','tavily')), address text,
    tested_address text, tested_at integer, test_result text, test_count integer
  ) strict;
  insert into search_service(id,service) select 1, case when exists(select 1 from secret where name='tavily') then 'tavily' else 'searxng' end;
  `,
  `
  -- The AI providers and models of the owner. sealed: the key, bound to this id, format and address. key_removed: the owner
  -- took the key away; without it "no key" means that the service needs none. rev goes up with every change.
  create table provider(
    id text primary key, name text not null, format text not null check(format in ('openai','anthropic')), address text not null,
    key_header text not null check(key_header in ('bearer','x-api-key')), sealed text, key_added_at integer, key_used_at integer,
    key_removed integer not null default 0, rev integer not null default 1, created_at integer not null
  ) strict;

  -- Prices in micro-dollars for a million tokens. All empty: there is no price for each call.
  -- answer_limit, usage_asked, thinking_field and reports_usage: what the test found out about the service.
  create table model(
    id text primary key, provider_id text not null references provider(id), model text not null, name text not null,
    context_tokens integer not null, max_output_tokens integer not null,
    price_in integer, price_cached integer, price_write integer, price_out integer,
    effort text, extra text not null default '{}', prompt_cache integer not null default 0,
    answer_limit text not null default 'max_tokens' check(answer_limit in ('max_tokens','max_completion_tokens')),
    usage_asked integer not null default 1, thinking_field integer not null default 1, reports_usage integer,
    tested_at integer, test_result text, test_status integer, rev integer not null default 1, created_at integer not null,
    check((price_in is null) = (price_out is null) and (price_in is null) = (price_cached is null) and (price_write is null or price_in is not null))
  ) strict;
  create index model_provider on model(provider_id);

  -- Empty means the default for all, which is the setting "default_model". The old column "model" is only a name to show.
  alter table agent add column model_id text references model(id);
  -- model_id has no reference, because a model can be removed and its spend stays. priced 0: the cost is not known, so micros is 0.
  alter table spend add column model_id text;
  alter table spend add column priced integer not null default 1;

  -- Whoever saved a z.ai key goes on with it. The key itself stays in "secret" until the server can seal it for the provider.
  insert into provider(id,name,format,address,key_header,key_added_at,key_used_at,created_at)
    select 'zai','z.ai','openai','https://api.z.ai/api/paas/v4','bearer',added_at,last_used_at,added_at from secret where name='zai';
  insert into model(id,provider_id,model,name,context_tokens,max_output_tokens,price_in,price_cached,price_out,effort,extra,created_at)
    select 'zai-glm-5.4','zai','glm-5.4','GLM-5.4',1000000,131072,1400000,260000,4400000,'high','{"thinking":{"type":"enabled","clear_thinking":true}}',created_at from provider;
  insert into setting(key,value) select 'default_model','"zai-glm-5.4"' from provider;
  update spend set model_id='zai-glm-5.4' where model='glm-5.4' and exists(select 1 from provider);
  update agent set model='' where model='glm-5.4';
  `,
  `
  -- The two directions of the Designer. A version that is not in here is never shown as a page.
  create table direction(
    file_version_id text primary key references file_version(id), task_id text not null references task(id),
    letter text not null check(letter in ('A','B')), name text not null, line text not null
  ) strict;
  create index direction_task on direction(task_id, letter);
  -- Empty for versions from before.
  alter table file_version add column lines integer;

  -- picked_version_id: the owner's pick. Only this file is handed on. without_pictures: the owner said to go on without them.
  alter table task add column picked_version_id text references file_version(id);
  alter table task add column without_pictures integer not null default 0;

  -- One row for each time the Designer looks at its pages. While it is open, the task waits for the camera. tries: the ones
  -- that failed. blind: the model could not see the pictures.
  create table look(
    id text primary key, task_id text not null references task(id), run_id text not null unique references run(id),
    version_a text not null references file_version(id), version_b text not null references file_version(id),
    state text not null check(state in ('open','done','failed','stopped')), tries integer not null default 0,
    blind integer not null default 0, created_at integer not null, closed_at integer
  ) strict;
  create unique index look_one_open on look(task_id) where state='open';
  create table picture(
    id text primary key, look_id text not null references look(id), file_version_id text not null references file_version(id),
    view text not null check(view in ('laptop','phone')), sha256 text not null, width integer not null, height integer not null,
    unique(look_id, file_version_id, view)
  ) strict;
  create index picture_sha on picture(sha256);

  -- Whether the model reads pictures. Empty: not known.
  alter table model add column images integer check(images in (0,1));

  -- SQLite cannot change a check, so these two are made again. Nothing refers to them.
  create table message_new(
    task_id text not null references task(id), seq integer not null, run_id text not null references run(id),
    kind text not null check(kind in ('opening','continue','nudge','model','tool','repair','owner','answer','look')),
    body text not null, created_at integer not null, failed integer not null default 0, primary key(task_id, seq)
  ) strict;
  insert into message_new(task_id,seq,run_id,kind,body,created_at,failed) select task_id,seq,run_id,kind,body,created_at,failed from message order by rowid;
  drop table message;
  alter table message_new rename to message;

  create table question_new(
    id text primary key, task_id text not null references task(id), run_id text not null references run(id),
    kind text not null check(kind in ('agent','engine','decision')), reason text not null, text text not null,
    choices text not null, detail text not null, created_at integer not null, answer text, closed_at integer
  ) strict;
  insert into question_new(id,task_id,run_id,kind,reason,text,choices,detail,created_at,answer,closed_at)
    select id,task_id,run_id,kind,reason,text,choices,detail,created_at,answer,closed_at from question order by rowid;
  drop table question;
  alter table question_new rename to question;
  create unique index question_one_open on question(task_id) where closed_at is null;

  -- One row for each time the owner is asked to pick, and one for each of his answers. An answer that he took back stays.
  create table decision(
    question_id text primary key references question(id), task_id text not null references task(id), round integer not null,
    version_a text not null references file_version(id), version_b text not null references file_version(id),
    looked integer not null, unique(task_id, round)
  ) strict;
  create table decision_answer(
    id integer primary key, question_id text not null references decision(question_id), answer text not null check(answer in ('A','B','neither')),
    feedback text, at integer not null, undone_at integer
  ) strict;
  create index decision_answer_question on decision_answer(question_id);
  `,
  `
  -- What the owner wants, with every decision and task that follows from it. "Waits for the owner" follows from its tasks.
  create table work_request(
    id text primary key, project_id text not null references project(id), state text not null check(state in ('open','finished','stopped')),
    max_decisions integer not null, created_at integer not null, updated_at integer not null
  ) strict;
  create index work_request_project on work_request(project_id, state);

  -- One row for each decision of the coordinator. text: its reason, message or question. Kind "step" starts tasks: ended_at is
  -- set when all of them have ended, read_by is the turn that gets the results. turn_id is empty for work that nobody decided.
  -- one_writer: a file belongs to one task of the step. 0 for steps from before, where tasks could wait for each other.
  create table handoff(
    id text primary key, request_id text not null references work_request(id), nr integer not null, turn_id text references task(id),
    kind text not null check(kind in ('step','finish','ask')), text text not null, post_id text references post(id), created_at integer not null,
    ended_at integer, read_by text references task(id), one_writer integer not null default 1, unique(request_id, nr), check(kind='step' or (ended_at is null and read_by is null))
  ) strict;
  create index handoff_turn on handoff(turn_id);
  create index handoff_read_by on handoff(read_by);
  create unique index handoff_post on handoff(post_id);

  alter table task add column request_id text references work_request(id);
  alter table task add column step_id text references handoff(id);
  create index task_request on task(request_id);
  create index task_step on task(step_id);
  alter table post add column request_id text references work_request(id);

  -- A task that waits for a stopped one can never start. It ends here, so that its request can end.
  with recursive blocked(id) as (
    select i.task_id from task_input i join task f on f.id=i.from_task_id join task t on t.id=i.task_id
      where i.file_version_id is null and i.arrived_at is null and f.state='stopped' and t.state='waiting'
    union select i.task_id from blocked b join task_input i on i.from_task_id=b.id join task t on t.id=i.task_id
      where i.file_version_id is null and i.arrived_at is null and t.state='waiting')
  update task set state='stopped' where id in (select id from blocked);

  -- Each earlier turn becomes a request, with the threads it opened as its one step. A chain in it goes on by itself as
  -- planned. The end of its last task brings a turn. Work that no coordinator opened is one request for each project.
  insert into work_request(id,project_id,state,max_decisions,created_at,updated_at)
    select 'old-' || t.id, t.project_id, case when t.state not in ('done','stopped') or exists(select 1 from task o where o.opened_by=t.id and o.state not in ('done','stopped')) then 'open'
      when t.state='stopped' then 'stopped' else 'finished' end, 8, t.created_at, t.updated_at from task t where t.routing=1 order by t.rowid;
  insert into work_request(id,project_id,state,max_decisions,created_at,updated_at)
    select 'given-' || project_id, project_id, case when sum(state not in ('done','stopped')) then 'open' else 'finished' end, 8, min(created_at), max(updated_at)
    from task where routing=0 and opened_by is null group by project_id;
  insert into handoff(id,request_id,nr,turn_id,kind,text,one_writer,created_at,ended_at)
    select 'old-step-' || opened_by, 'old-' || opened_by, 1, opened_by, 'step', 'Started before Corpo kept the reasons.', 0, min(created_at), case when sum(state not in ('done','stopped')) then null else max(updated_at) end
    from task where opened_by is not null group by opened_by;
  insert into handoff(id,request_id,nr,turn_id,kind,text,one_writer,created_at,ended_at)
    select 'given-step-' || project_id, 'given-' || project_id, 1, null, 'step', 'Started without the coordinator.', 0, min(created_at), case when sum(state not in ('done','stopped')) then null else max(updated_at) end
    from task where routing=0 and opened_by is null group by project_id;
  update task set request_id='old-' || id where routing=1;
  update task set request_id='old-' || opened_by, step_id='old-step-' || opened_by where opened_by is not null;
  update task set request_id='given-' || project_id, step_id='given-step-' || project_id where routing=0 and opened_by is null;
  update post set request_id='old-' || task_id where task_id in (select id from task where routing=1);
  `,
  `
  -- How the last test with a picture went. The test before this one said "cannot read pictures" too easily, so that is asked again.
  alter table model add column images_test text;
  update model set images=null where images=0;
  `,
  `
  -- Who did something. There is only the owner until he can invite others. Empty in an event: Corpo did it itself, or it is from before.
  create table person(
    id text primary key, name text not null, role text not null check(role in ('owner')), created_at integer not null
  ) strict;
  insert into person(id,name,role,created_at) select 'owner', name, 'owner', created_at from account;
  alter table event add column person_id text references person(id);

  -- An empty limit means the one for everyone. version: the number of the newest row in agent_version.
  alter table agent add column department text not null default '';
  alter table agent add column paused_at integer;
  alter table agent add column limit_ms integer;
  alter table agent add column limit_tokens integer;
  alter table agent add column limit_micros integer;
  alter table agent add column version integer not null default 1;

  -- What an agent was after each change. The model, the pause and the access to plugins are not in here, because they count at once.
  create table agent_version(
    id text primary key, agent_id text not null references agent(id), nr integer not null, name text not null, about text not null,
    prompt text not null, department text not null, max_output_tokens integer, limit_ms integer, limit_tokens integer, limit_micros integer,
    person_id text references person(id), created_at integer not null, unique(agent_id, nr)
  ) strict;
  insert into agent_version(id,agent_id,nr,name,about,prompt,department,max_output_tokens,created_at)
    select 'first-' || id, id, 1, name, about, prompt, '', max_output_tokens, created_at from agent;

  -- What the task works with from its first message to its end. Empty: it has not started, or it ended before Corpo kept this.
  alter table task add column agent_version_id text references agent_version(id);
  update task set agent_version_id='first-' || agent_id
    where state not in ('done','stopped') and exists(select 1 from message where task_id=task.id);
  `,
  `
  -- version: the number of the newest row in skill_version. A removed skill stays, because tasks refer to its versions.
  create table skill(
    id text primary key, name text not null, version integer not null, created_at integer not null, removed_at integer
  ) strict;
  create unique index skill_name on skill(name) where removed_at is null;
  create table skill_version(
    id text primary key, skill_id text not null references skill(id), nr integer not null, name text not null, description text not null,
    person_id text references person(id), created_at integer not null, unique(skill_id, nr)
  ) strict;
  -- The texts are in here and not in the file store, so that its clean-up cannot touch them.
  create table skill_file(
    skill_version_id text not null references skill_version(id), path text not null, text text not null, primary key(skill_version_id, path)
  ) strict;

  -- How an agent uses a skill. own: its values for the settings, by their id.
  create table agent_skill(
    agent_id text not null references agent(id), skill_id text not null references skill(id), "on" integer not null check("on" in (0,1)),
    use text not null check(use in ('fits','always')), own text not null, primary key(agent_id, skill_id)
  ) strict;

  -- What a task got with its first message, and keeps to its end. final: the values of the settings, by their id.
  -- opened_at: when the agent opened it for the first time.
  create table task_skill(
    task_id text not null references task(id), skill_version_id text not null references skill_version(id),
    use text not null check(use in ('fits','always')), final text not null, opened_at integer, primary key(task_id, skill_version_id)
  ) strict;
  create index task_skill_version on task_skill(skill_version_id);
  `,
  `
  -- backup: empty means the one for everyone, which is the setting "default_backup". Else "none" or the id of a model.
  alter table agent add column backup text;
  -- rest: this model failed, so new tasks with a backup do not call it for a while. JSON with until, reason and text.
  alter table model add column rest text;

  -- One row for each time a task went on with its backup. The names stay when a model is removed. who: the provider of the
  -- first model. text: what the owner is told about it, in our own words. rested: the first model was not called, because it
  -- rests. after_seq and after_spend: the last message and the last call before the switch.
  create table model_switch(
    id integer primary key, task_id text not null references task(id), from_id text not null, to_id text not null,
    from_name text not null, to_name text not null, who text not null, reason text not null, text text not null, rested integer not null,
    after_seq integer not null, after_spend integer not null, at integer not null,
    ended_at integer, ended_seq integer, ended_by text check(ended_by in ('again','changed','end'))
  ) strict;
  create unique index model_switch_one_open on model_switch(task_id) where ended_at is null;
  create index model_switch_task on model_switch(task_id);
  `,
  `
  -- The feeds that a task asked for, with the result of the last time. name: what the feed calls itself. problem: why it
  -- could not be read, in our own words.
  create table feed_read(
    task_id text not null references task(id), url text not null, name text, problem text, at integer not null, primary key(task_id, url),
    check((name is null) <> (problem is null))
  ) strict;
  -- The entries that a task was shown. They are used up when its brief is handed in.
  create table feed_offer(task_id text not null references task(id), url text not null, primary key(task_id, url)) strict;

  -- day: in the time zone of the owner when it was handed in. mark: what he said about it, empty for nothing.
  create table brief(
    id text primary key, task_id text not null unique references task(id), file_version_id text not null references file_version(id),
    day text not null, title text not null, intro text not null, created_at integer not null,
    mark text check(mark in ('useful','not useful')), marked_at integer
  ) strict;
  create table brief_story(
    brief_id text not null references brief(id), nr integer not null, title text not null, url text not null, source text not null,
    text text not null, why text not null, topic text not null, mark text check(mark in ('more','less')), marked_at integer, primary key(brief_id, nr)
  ) strict;
  `,
  `
  -- Starts a task for one agent at its time. agent_id has no reference, because an agent that never worked can be removed.
  -- days: such as 12345, Monday is 1. on_since: empty while it is off. changed_at: of the time, the days or the zone.
  -- person_id: who made it. A removed one stays, because its tasks refer to it.
  create table schedule(
    id text primary key, project_id text not null references project(id), agent_id text not null, title text not null, instructions text not null,
    time text not null, days text not null, time_zone text not null, limit_ms integer not null, limit_micros integer not null,
    version integer not null default 1, on_since integer, changed_at integer not null, paused_at integer, paused_why text,
    person_id text references person(id), created_at integer not null, removed_at integer
  ) strict;
  create index schedule_project on schedule(project_id);

  -- One row for each day that is used up, and one for each "run now", which has no day. at: when it really happened.
  create table schedule_run(
    id text primary key, schedule_id text not null references schedule(id), day text, planned_at integer, at integer not null,
    skipped text check(skipped in ('left out','not started')), reason text, task_id text references task(id), unique(schedule_id, day)
  ) strict;
  create index schedule_run_task on schedule_run(task_id);
  `,
  `
  -- A plugin that was installed from a folder. Everything of it is in here, so the folder is not read again. facts: what Corpo
  -- understood of its plugin.json, as JSON. allowed: the ids of what the owner allowed, as JSON. installation: new with each
  -- install and update, so that an older link to its page ends.
  create table plugin(
    id text primary key, version text not null, checksum text not null, installation text not null, facts text not null, allowed text not null,
    installed_at integer not null, person_id text references person(id)
  ) strict;
  create table plugin_file(plugin_id text not null references plugin(id), path text not null, content blob not null, primary key(plugin_id, path)) strict;
  -- The skills that it brought. name: in the plugin. version: of the skill, with the text of the plugin. was_there: the skill is
  -- older than the plugin, so it stays when the plugin goes.
  create table plugin_skill(
    plugin_id text not null references plugin(id), name text not null, skill_id text not null references skill(id), version integer not null,
    was_there integer not null check(was_there in (0,1)), primary key(plugin_id, name)
  ) strict;
  create index plugin_skill_skill on plugin_skill(skill_id);
  `,
  `
  -- origin: the catalogue of Corpo, or a file that the owner brought.
  alter table plugin add column origin text not null default 'catalogue' check(origin in ('catalogue','file'));

  -- A package from a file that the owner has not installed yet. It waits for some days. id: of the plugin in it, so only the
  -- newest one of a plugin waits. file_name: as the browser said it, cleaned.
  create table package(
    id text primary key, checksum text not null, file_name text not null, person_id text references person(id), created_at integer not null
  ) strict;
  create table package_file(package_id text not null references package(id), path text not null, content blob not null, primary key(package_id, path)) strict;
  `,
]
