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
]
