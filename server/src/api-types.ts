// Everything the API sends and takes. Types only, so the web app can use this file as it is.
// Ids are texts, times are milliseconds since 1970, money is in micro-dollars (a millionth of a dollar).

export type ErrorCode =
  | 'not_signed_in' | 'wrong_sign_in' | 'no_account' | 'too_many_tries'
  | 'cross_origin' | 'not_json' | 'not_zip' | 'wrong_host' | 'bad_input' | 'too_large' | 'not_found'
  | 'already_answered' | 'request_id_used' | 'in_use' | 'changed' | 'too_many_streams' | 'internal'
  | 'unknown_tool' | 'not_allowed' | 'too_many_calls'
  | 'would_replace' | 'too_many_waiting'

/** Every answer with a status of 400 or more. The message is plain English and may be shown. */
export interface ApiError { error: ErrorCode; message: string }

/** The number of the last event that this answer includes. Live events up to it are already in the answer. */
export interface Read { asOf: string }

// Account

export interface SignInRequest { password: string; /** Six digits, or a backup code. */ code: string }
export interface SignInAnswer { name: string }
export type Me =
  | { signedIn: false; hasAccount: boolean }
  | { signedIn: true; name: string; sessionId: string; backupCodesLeft: number; asOf: string }

export interface SessionInfo { id: string; device: string; createdAt: number; lastSeenAt: number; expiresAt: number; current: boolean }
export interface SessionsAnswer extends Read { sessions: SessionInfo[] }
export interface EndedAnswer { /** How many sessions ended. */ ended: number }

// Work

export type TaskState = 'waiting' | 'queued' | 'working' | 'needs_you' | 'stopped' | 'done'
/** `model` is the one its next call goes to, empty while none is chosen. */
export interface AgentInfo { id: string; name: string; model: string }
export interface Amounts { ms: number; tokens: number; costMicros: number }
/**
 * Whether the money next to it is the whole truth. "none": every call was made with a model without a price, so there is
 * no amount to show. "some": the amount leaves such calls out.
 */
export type Measured = 'all' | 'some' | 'none'

/**
 * Why a task goes on with its backup model. credit: no credit. key: the key was not accepted. no_key: it was removed.
 * missing: the address or the model is not known. busy: too many requests. failing: errors, or no whole answer.
 */
export type SwitchReason = 'credit' | 'key' | 'no_key' | 'missing' | 'busy' | 'failing' | 'unreachable'

export interface TaskInfo {
  id: string
  threadId: string
  title: string
  state: TaskState
  agent: AgentInfo
  /** The tasks whose files this one needs. `arrived` once their files were handed over. */
  waitsFor: { taskId: string; threadId: string; title: string; state: TaskState; arrived: boolean }[]
  /** Saved so far. While `runningSince` is set, add the time since then to `ms`. A model call counts its highest possible cost until its answer is in. */
  used: Amounts & { measured: Measured }
  limit: Amounts
  /** Set only while this server really works on the task. */
  runningSince: number | null
  /** The Designer waits for pictures of its pages. The state is "waiting" then, and no time is counted. */
  waitsForCamera: boolean
  /** Set while it works with its backup, by the names of both models. It stays there until it ends, or until the owner chooses "Try again" on a question about a model. */
  backup: { model: string; first: string; reason: SwitchReason; since: number } | null
  /** The request and the decision that started it, see RequestInfo. Null for work that was given without the coordinator. */
  requestId: string | null
  decisionId: string | null
  createdAt: number
  updatedAt: number
}

export type StepKind = 'model' | 'tool' | 'owner' | 'question' | 'result' | 'notice'
/** "running" is sent only while this server really does the step. */
export type StepState = 'running' | 'ok' | 'failed'

export interface StepLine {
  id: string
  kind: StepKind
  /** The tool's name, for kind "tool". */
  tool: string | null
  /** One short line: a path and version for a tool, the start of the text for the other kinds. */
  target: string | null
  /**
   * Fixed words for what the Designer did: "Saved direction A", "Looked at the pages" or "Asked you to pick". For a skill:
   * "Opened the skill NAME, version N" or "Read FILE of the skill NAME, version N". Null for every other step, and while it runs or when it failed.
   */
  title: string | null
  state: StepState
  startedAt: number
  /** Null while it runs, for an open question, and when a cut step has no known end. */
  endedAt: number | null
  /** For kind "model". */
  usage: { tokens: number; tokensIn: number | null; tokensCached: number | null; tokensOut: number | null; costMicros: number; measured: Measured; /** The real numbers are not known, so these are the highest possible ones. */ reserved: boolean } | null
  /** For kind "model": the name of the one that was called. */
  model: string | null
}

export interface Step extends StepLine {
  /**
   * Of a "notice" that the backup goes on, or with `back` that the first model is asked again. `rested`: the first model was
   * not called, because it had failed in another task shortly before. `target` says it in fixed words.
   */
  backup: { first: string; backup: string; reason: SwitchReason; rested: boolean; back: boolean } | null
  /** Of a look at the pages, in the order in which the Designer got them. Empty for every other step. */
  pictures: PictureInfo[]
  /**
   * Of an open_skill that gave a text. `version` is the one that the task keeps, `file` is null for the skill itself.
   * `versionNow` is null when the skill was removed. Null for every other step.
   */
  skill: { id: string; name: string; version: number; file: string | null; versionNow: number | null } | null
  /** The file version that a write_file, save_direction or read_file step touched, when it is known for certain. */
  fileVersionId: string | null
  /**
   * tool: the arguments as the model wrote them (JSON), and the result or the error.
   * model: `result` is the text the model said. owner: `result` is the message.
   * question: `arguments` is the question, `result` the answer.
   * Each text is cut at 20 KB; `cut` says that at least one was.
   */
  detail: { arguments: string | null; result: string | null; error: string | null; cut: boolean }
}

export interface QuestionInfo {
  id: string
  taskId: string
  threadId: string
  threadTitle: string
  projectId: string
  projectName: string
  agent: AgentInfo
  /**
   * "agent": any text answers it, the choices are suggestions. "engine": the answer must be the id of a choice.
   * "decision": the Designer shows two directions. The choices are A and B; "neither" with feedback goes to /api/decisions/:id/answer.
   */
  kind: 'agent' | 'engine' | 'decision'
  /**
   * agent, time, tokens, money, day, no_progress, no_hand_in, provider, config, no_model or internal;
   * key and credit (these two and no_model are solved under Settings, AI models), busy, too_long, sensitive, context;
   * repeats (the Designer saved one page again and again);
   * When neither the first model nor its backup could go on, it is the reason of the first one, and the text names both.
   * routing: the coordinator could not decide, the choices are the agents;
   * decisions: the limit of decisions in one request is reached, the choices are more, finish and stop;
   * camera: the page camera does not run or failed, the choices are more, without and stop; decision: see `decision`.
   */
  reason: string
  text: string
  choices: { id: string; label: string }[]
  createdAt: number
  /** Set for kind "decision" only. */
  decision: DecisionInfo | null
}

export interface FileInfo {
  versionId: string; path: string; version: number; size: number; createdAt: number
  /** Written by an agent that had read text from the web, or another file with this mark. */
  untrusted: boolean
}

// The Designer

export type DirectionLetter = 'A' | 'B'
/** A page direction. Show it with a link from /api/pages/:versionId, in a frame. */
export interface DirectionInfo {
  letter: DirectionLetter
  /** A short name and one line that says what it is, in the words of the Designer. */
  name: string
  line: string
  versionId: string; path: string; version: number; size: number; lines: number; createdAt: number
  untrusted: boolean
  /** Of exactly this version, laptop first. Empty when the Designer did not look at it. */
  pictures: PictureInfo[]
}
/** Load the PNG from /api/pictures/:id. It shows at most the top 2,400 px of the page, made smaller to fit. */
export interface PictureInfo { id: string; versionId: string; letter: DirectionLetter; view: 'laptop' | 'phone'; width: number; height: number }

export interface DecisionInfo {
  /** The same as the id of the question. */
  id: string
  /** 1 for the first time that the owner was asked. */
  round: number
  /** A, then B. */
  directions: [DirectionInfo, DirectionInfo]
  /** False: "The Designer could not look at its pages". */
  looked: boolean
  /** Null while the question is open, and when the task was stopped without an answer. */
  answer: { pick: DirectionLetter | 'neither'; feedback: string | null; at: number } | null
  /** True until the coordinator has started the next step after the pick, and while no other task has received the picked file. */
  canUndo: boolean
}
/** For the page of one decision, open or answered. */
export interface DecisionAnswer extends Read {
  decision: DecisionInfo
  /** The question of the Designer, in its own words. */
  text: string
  /** False once it is answered, or when the task was stopped. */
  open: boolean
  askedAt: number
  project: { id: string; name: string }
  thread: { id: string; title: string }
  task: TaskInfo
  /** The rounds before this one, oldest first. */
  earlier: DecisionInfo[]
  /** Every pick that the owner took back, oldest first. */
  undone: { pick: DirectionLetter; at: number; undoneAt: number }[]
  /** The tasks that wait for the picked file or got it. */
  next: { taskId: string; threadId: string; title: string; state: TaskState; agent: AgentInfo; received: boolean }[]
}
/** `feedback` is needed for "neither" and ignored for a pick. */
export interface DecideRequest { requestId: string; pick: DirectionLetter | 'neither'; feedback?: string }
export interface UndoPickRequest { requestId: string }
/** After an undo the question is open again, and a turn of the coordinator that was going to read the pick is cancelled. Error in_use: the next step was already started. */
export interface UndoPickAnswer extends Read { undone: true }
/** The address for the frame. It works until `until`; a page that is already shown stays. */
export interface PageLinkAnswer { url: string; until: number }

/** One version of a file in the list of a project. */
export interface VersionInfo {
  versionId: string; version: number; size: number; createdAt: number
  /** Null for versions from before Corpo counted them. */
  lines: number | null
  /** "From the web", see FileInfo. */
  untrusted: boolean
  agent: AgentInfo
  taskId: string
  taskState: TaskState
  threadId: string
  threadTitle: string
  /** Set for a page of the Designer. `pick` is "open" until the owner picked. */
  direction: { letter: DirectionLetter; name: string; line: string; pick: 'open' | 'picked' | 'not picked' } | null
}
export interface ProjectFile { path: string; /** Oldest first, never empty. */ versions: VersionInfo[] }
export interface FilesAnswer extends Read { files: ProjectFile[] }

export interface InputInfo extends FileInfo { fromTaskId: string; fromThreadId: string; arrivedAt: number }

export interface PostInfo {
  id: string
  author: 'owner' | 'agent'
  agent: AgentInfo | null
  text: string
  createdAt: number
  /** "waiting": the agent reads it after its current step. "delivered": it did. "none": it is only saved. */
  delivery: 'waiting' | 'delivered' | 'none'
  /** Set on the line that Corpo itself writes in the project chat when a thread is finished. No model wrote it. */
  finished: { taskId: string; threadId: string; title: string; files: FileInfo[] } | null
  /** Set on a line that tells of a decision of the coordinator. The text holds the reason and who works next. */
  decision: { id: string; requestId: string; kind: DecisionKind } | null
}

// Requests: what the owner wants, and how the coordinator goes on with it, one step at a time.

/** "waiting": something in it needs the owner. */
export type RequestState = 'open' | 'waiting' | 'finished' | 'stopped'
/** step: it started agents. finish: it told the owner something, usually the end. ask: it asked the owner. */
export type DecisionKind = 'step' | 'finish' | 'ask'
export interface StepTaskInfo { taskId: string; threadId: string; title: string; state: TaskState; agent: AgentInfo; /** Exactly these file versions were handed to it. */ given: FileInfo[] }
export interface DecidedInfo {
  id: string
  /** From 1, in the order of the request. */
  nr: number
  kind: DecisionKind
  /** The reason of a step, the message or the question, in the words of the coordinator. */
  text: string
  at: number
  /** Its line in the project chat. Null for a question, and for work from before there were requests. */
  postId: string | null
  /** The coordinator had read text from the web when it decided. */
  untrusted: boolean
  /** For a step: who works at the same time, one to five. Empty for the other kinds. */
  tasks: StepTaskInfo[]
  /** For a step: when its last task had ended. */
  endedAt: number | null
}
export interface RequestInfo {
  id: string
  state: RequestState
  createdAt: number
  updatedAt: number
  /** The posts of the owner that belong to it, oldest first. */
  posts: { id: string; text: string; createdAt: number }[]
  /** Oldest first. */
  decisions: DecidedInfo[]
  /** After this many decisions the owner is asked. Questions do not count. */
  maxDecisions: number
  /** The coordinator, while it decides or waits for an answer. */
  turn: { taskId: string; state: TaskState } | null
}
export interface RequestsAnswer extends Read { requests: RequestInfo[] }

export interface ProjectLine {
  id: string
  name: string
  goal: string
  createdAt: number
  chatThreadId: string
  /** How many tasks are in each state. */
  tasks: Record<TaskState, number>
  openQuestions: number
}
export interface ProjectsAnswer extends Read { projects: ProjectLine[] }

export interface ThreadLine {
  id: string
  title: string
  createdAt: number
  /** Null for a thread that no agent works in. */
  task: TaskInfo | null
  currentStep: StepLine | null
}
export interface ProjectAnswer extends Read {
  project: { id: string; name: string; goal: string; createdAt: number; chatThreadId: string }
  /** Without the project chat, oldest first. */
  threads: ThreadLine[]
  /** The coordinator, while it reads new messages of the project chat or waits for an answer. Stop it like any task. */
  coordinator: { taskId: string; state: TaskState; runningSince: number | null; question: QuestionInfo | null } | null
}
export interface PostsAnswer extends Read { threadId: string; posts: PostInfo[] }

export interface ThreadAnswer extends Read {
  project: { id: string; name: string }
  thread: { id: string; title: string; createdAt: number; isProjectChat: boolean }
  /** `agentVersion` is what the agent was when the task started, and the task keeps it. Null: not started yet, or it ended before Corpo kept this. */
  task: (TaskInfo & { instructions: string; agentVersion: number | null; agentVersionNow: number; skills: TaskSkill[] }) | null
  inputs: InputInfo[]
  /** Every version this task saved, oldest first. */
  files: FileInfo[]
  posts: PostInfo[]
  question: QuestionInfo | null
  steps: Step[]
}
/**
 * A skill that the task got when it started, and keeps. One with the use "always" is in the instructions and is never
 * opened. `versionNow` is null when the skill was removed.
 */
export interface TaskSkill { id: string; name: string; version: number; use: SkillUse; opened: boolean; versionNow: number | null }
/** A schedule that Corpo switched off after three days in a row that did not end well. `why` names the days. */
export interface PausedSchedule { id: string; title: string; projectId: string; projectName: string; why: string; since: number }
/** All that needs the owner. A schedule leaves `paused` when it is switched on again or removed. */
export interface QuestionsAnswer extends Read { questions: QuestionInfo[]; /** Oldest first. */ paused: PausedSchedule[] }

// Home

export interface HomeTask extends ThreadLine { task: TaskInfo; project: { id: string; name: string } }
/** Counts what the limits count: the real cost, and for a call that runs now its highest possible cost. */
export interface HomeCost { micros: number; /** The part of it that is held for calls that run now. */ heldMicros: number; measured: Measured }
/** Today and the six days before. */
export interface HomeWeek {
  count: number
  /** Oldest first, today last. */
  days: { day: string; count: number }[]
  /** The same seven days one week earlier, up to the same time of day. Null while the oldest project is younger than these days. */
  before: number | null
}
export interface HomeProject {
  id: string
  name: string
  /** With a turn of the Coordinator. */
  working: number
  /** Open questions, also one of the Coordinator. */
  waitsForYou: number
  /** In the last 30 days, without turns of the Coordinator. Their cost is in `cost`. */
  finished: number
  cost: HomeCost
  /** The newest change of a task. Null while nothing happened in it. */
  lastAt: number | null
}
export interface HomeAgent {
  id: string
  name: string
  about: string
  builtin: string | null
  pausedAt: number | null
  /** Of its open tasks: one that works, then queued, waiting, needs you, and of these the newest. `threadId` is the project chat for the Coordinator. */
  now: { title: string; threadId: string; projectId: string; state: TaskState } | null
  /** All its open tasks. */
  open: number
  /** In the last 30 days. Both are 0 for the Coordinator, whose turns are no tasks. */
  finished: number
  stopped: number
  cost: HomeCost
}
export type HomeProblem =
  /** `id` is its thread. `reason` is the one of its last question, see QuestionInfo, or null when it had none. */
  | { kind: 'stopped'; id: string; title: string; project: { id: string; name: string }; agent: AgentInfo; reason: string | null; at: number }
  /** A model that failed and is left out until then. */
  | { kind: 'model'; id: string; name: string; reason: SwitchReason; until: number }
  /** A paused agent. */
  | { kind: 'agent'; id: string; name: string; at: number }
  | { kind: 'limit'; limitMicros: number }

/**
 * Everything on Home, counted at one moment. Days are those of the time zone of the limits. `questions` and `paused` are
 * those of /api/questions and complete. Every other list is short, and its `total` says how many there are.
 */
export interface HomeAnswer extends QuestionsAnswer {
  /** False while no AI model is saved. */
  hasModel: boolean
  /** False in a new company. */
  hasProject: boolean
  /** When the oldest project was made. */
  since: number | null
  /** Midnight, the next midnight and the clock of the server. */
  day: { start: number; end: number; now: number; timeZone: string }
  /** `now` and `waiting` (for a place) count turns of the Coordinator too, because they take a place. Together they are `live.total`. */
  working: { now: number; waiting: number; atOnce: number }
  /** Without turns of the Coordinator. */
  finished: HomeWeek
  stopped: HomeWeek
  spent: {
    today: HomeCost
    /** With what the owner allowed for today. */
    limitMicros: number
    /** A task asks because of the limit of today, or the limit is used up. */
    reached: boolean
    /** What the calls cost that began yesterday up to the same time of day. Null when there was no project yesterday. */
    yesterdayByNow: HomeCost | null
    /** 14 days, today last. */
    days: (HomeCost & { day: string })[]
  }
  /** What works, then what is queued, each from the oldest start. `routing`: a turn of the Coordinator. Its `id` and `threadId` are the project chat. */
  live: { total: number; list: (HomeTask & { routing: boolean })[] }
  /** The newest activity first. */
  projects: { total: number; list: HomeProject[] }
  /** Those that work first, then queued, waiting, needs you and free. Within each the highest cost first. */
  agents: { total: number; list: HomeAgent[] }
  /** The next start of each schedule that can start. */
  coming: { total: number; list: { id: string; title: string; at: number; agent: { id: string; name: string } | null; project: { id: string; name: string } }[] }
  /** Finished tasks, newest first. `file` is the first of its result files. */
  recent: { total: number; list: (HomeTask & { file: { versionId: string; path: string } | null })[] }
  /** The limit of the day, models that rest, paused agents, and the tasks that were stopped in the last 7 days. */
  problems: { total: number; list: HomeProblem[] }
}

// Agents. Each change makes a new version. A task keeps the version it started with; the model, a pause and plugins count at once.

export type RunState = 'queued' | 'working' | 'asked' | 'stopped' | 'done'
/** For one task. Null: the one for everyone. The bounds are those of /api/limits for a task. */
export interface AgentLimits { ms: number | null; tokens: number | null; micros: number | null }
/** What a version holds. */
export interface AgentFields {
  /** 1 to 60 characters. No two agents have the same one, also when only the capitals differ. */
  name: string
  /** One line, 1 to 200 characters. The Coordinator chooses by it. May be empty for an agent from before. */
  about: string
  /** 1 to 40,000 characters. */
  prompt: string
  /** One line, up to 40 characters, may be empty. */
  department: string
  /** 1,000 to 1,000,000. Null only for an agent from before that never had one. */
  maxOutputTokens: number | null
  limits: AgentLimits
}

export interface AgentLine {
  id: string
  name: string
  about: string
  /** "coordinator", "researcher", "product-manager" or "designer" for those that Corpo made. */
  builtin: string | null
  department: string
  paused: boolean
  version: number
  /** The one its next call goes to. `own` is false for the default model. Null while none is chosen. */
  model: { name: string; own: boolean } | null
  /** Those it can use now, with open_skill while it has a skill on, and the ones of its plugins. */
  tools: string[]
  /**
   * Its newest open task, but one that works comes first. A turn of the Coordinator leads to the project chat. While
   * `runningSince` is set, add the time since then to `usedMs`. `runId` is null while the task waits or needs the owner.
   */
  now: { taskId: string; threadId: string; projectId: string; title: string; state: TaskState; runId: string | null; runningSince: number | null; usedMs: number; limitMs: number } | null
  /** Of runs that started today, in the time zone of the owner. Work that runs now is counted up to this answer. */
  usedTodayMs: number
  /** This week starts on Monday. A run counts where it started. */
  weekMs: number
  runsWeek: number
  /** A call that runs now counts its highest possible number, as in TaskInfo. */
  tokensWeek: number
}
export interface AgentsAnswer extends Read {
  /** `working`: the runs that work now, of at most `atOnce`. */
  summary: { agents: number; working: number; atOnce: number; weekMs: number; weekTokens: number }
  /** The Coordinator first, then in the order they were made. */
  agents: AgentLine[]
  /** Those in use, sorted. */
  departments: string[]
  /** Oldest first. A run that started yesterday and still works is not in here. */
  runsToday: { agentId: string; runId: string; taskId: string; threadId: string; projectId: string; title: string; state: RunState; startedAt: number; endedAt: number | null }[]
  /** `start` is midnight today in the time zone of the owner, `now` the clock of the server. */
  day: { start: number; now: number; timeZone: string }
  /** A ready-made start for a new agent. */
  template: { name: string; about: string; prompt: string }
}

export interface AgentDetail extends AgentLine, AgentFields, BackupInfo {
  /** The name of `backupNow`. */
  backupName: string | null
  /** The rules that Corpo adds after the instructions. Nobody can change them. */
  added: string
  limitsForAll: { ms: number; tokens: number; micros: number }
  /** What the owner may do with it. Everybody can be changed. */
  can: { pause: boolean; remove: boolean; copy: boolean; restoreOriginal: boolean; plugins: boolean; skills: boolean }
  /** The instructions and the answer length are still those that Corpo wrote. False for an agent of the owner. */
  isOriginal: boolean
  /** Newest first. `by` is null when Corpo itself did it, or before it kept this. `changed`: what differs from the version before. */
  versions: { nr: number; createdAt: number; by: string | null; changed: (keyof AgentFields)[] }[]
  /** Empty for the Coordinator and the Designer, who never get one. */
  plugins: { id: string; name: string; allowed: boolean }[]
  /** Every skill, also those that are off, oldest first. `values` are only its own, the start values are in `settings`. Empty for the Coordinator, who never gets one. */
  skills: ({ id: string; name: string; description: string; settings: SkillSetting[] } & AgentUse)[]
  /** Characters that the skills with the use "always" have together, and how many they may have. */
  always: { used: number; max: number }
  /** The newest 20. `ms` of one that works is counted up to this answer. `version` is null for work from before Corpo kept it. */
  runs: { runId: string; taskId: string; threadId: string; projectId: string; title: string; state: RunState; startedAt: number; ms: number; tokensIn: number; tokensOut: number; calls: number; version: number | null }[]
}
export interface AgentAnswer extends Read { agent: AgentDetail }
export interface AgentVersionAnswer extends Read { version: AgentFields & { nr: number; createdAt: number } }

/** `maxOutputTokens` is 32,000 when it is left out. `backup` is "same", "none" or the id of a model, and "same" when it is left out. `plugins` are ids. `skills` are those that are on from its first task. Error in_use: the name is taken. */
export interface NewAgentRequest extends Omit<AgentFields, 'maxOutputTokens'> { requestId: string; maxOutputTokens?: number; modelId: string | null; backup?: string; plugins: string[]; skills?: { skillId: string; use: SkillUse; values: Record<string, string> }[] }
export interface NewAgentAnswer extends Read { agentId: string }
/** All fields. `basedOn` is the version that the page showed. Error changed: there is a newer one. Counts for tasks that start after it. */
export interface ChangeAgentRequest extends AgentFields { requestId: string; basedOn: number; maxOutputTokens: number }
/** The newest version. It is `basedOn` itself when nothing was different. */
export interface AgentSavedAnswer extends Read { version: number }
/** A paused agent gets no new work. What it has already goes on. */
export interface PauseAgentRequest { requestId: string; paused: boolean }
export interface PauseAgentAnswer extends Read { paused: boolean }
/** Always makes a new version. "original" takes the instructions and the answer length that Corpo wrote, and leaves the rest. */
export interface RestoreAgentRequest { requestId: string; basedOn: number; version: number | 'original' }
/** Error in_use: Corpo made it, or it has worked. The answer is a RemovedAnswer. */
export interface RemoveAgentRequest { requestId: string }

// Skills: folders of text files in the open Agent Skills format. Each change makes a new version. A task keeps the versions,
// the use and the values that it started with.

/** "fits": the agent reads name and description, and opens the skill itself. "always": the whole text is in its instructions. */
export type SkillUse = 'fits' | 'always'
export type SettingKind = 'text' | 'number' | 'choice' | 'yes or no'
/**
 * One question of corpo.json. `value` is what an agent gets until it has its own: one line of up to 2,000 characters, a whole
 * number up to 1,000,000, one of the choices, or "yes" or "no".
 */
export interface SkillSetting {
  /** Small letters, digits and dashes. In a draft it may be empty, then it is made from the label. */
  id: string
  /** 1 to 60 characters. */
  label: string
  kind: SettingKind
  value: string
  /** 2 to 10 for the kind "choice", else empty. */
  choices: string[]
}
export interface SkillFile { path: string; text: string }
export interface SizedFile extends SkillFile { /** In bytes. */ size: number }
/** `values` are only its own, by the id of the setting. One that no longer fits the settings of the skill is left out. */
export interface AgentUse { on: boolean; use: SkillUse; values: Record<string, string> }
/** What the skill wants and Corpo cannot do yet. It blocks nothing. For a program, `name` is what runs it and `path` the file. */
export type SkillNeed = { kind: 'program'; name: string; path: string } | { kind: 'tool'; name: string; path: null }

/** What the editor changes. */
export interface SkillDraft {
  /** Small letters, digits and single dashes, up to 64 characters. */
  name: string
  /** 1 to 1,024 characters. Line breaks become spaces. */
  description: string
  /** SKILL.md without its head. All of SKILL.md may have 64,000 bytes. */
  body: string
  /** All others, without SKILL.md and corpo.json. A skill may have 100 files with 1,000,000 bytes together. */
  files: SkillFile[]
  /** At most 10. Ignored while `broken` is set. */
  settings: SkillSetting[]
  /** The raw text of corpo.json while it cannot be read, else null. It is saved as it is. */
  broken: string | null
}

export interface SkillLine {
  id: string
  name: string
  description: string
  version: number
  /** How many, with SKILL.md and corpo.json. */
  files: number
  bytes: number
  changedAt: number
  /** Tasks in which it was opened since Monday, in the time zone of the owner. */
  openedThisWeek: number
  /** Why corpo.json cannot be read. Agents then get the text without settings. */
  problem: string | null
  /** Those that have it on. */
  agents: { id: string; name: string }[]
}
/** Oldest first. */
export interface SkillsAnswer extends Read { skills: SkillLine[] }
/** The fields of a draft are here too. Its `files` are `allFiles` without SKILL.md and corpo.json. */
export interface SkillDetail extends Omit<SkillLine, 'agents'> {
  body: string
  settings: SkillSetting[]
  broken: string | null
  /** SKILL.md first, then corpo.json, then by path. */
  allFiles: SizedFile[]
  needs: SkillNeed[]
  /** Everybody who can have skills, also those that have it off. `effective` has a value for each setting. */
  agents: ({ id: string; name: string; effective: Record<string, string> } & AgentUse)[]
  /** Newest first. `by` is null when Corpo itself did it. `changed`: what differs from the version before. */
  versions: { nr: number; createdAt: number; by: string | null; changed: SkillPart[] }[]
}
export type SkillPart = 'name' | 'description' | 'text' | 'files' | 'settings'
export interface SkillAnswer extends Read { skill: SkillDetail }
export interface SkillVersionAnswer extends Read { version: { nr: number; createdAt: number; name: string; description: string; files: SizedFile[]; settings: SkillSetting[] } }

/** Characters that nobody can see, taken out of a text. `count` is never 0. */
export interface RemovedCharacters { path: string; count: number }
/** Error in_use: the name is taken. No agent uses a new skill. */
export interface NewSkillRequest { requestId: string; draft: SkillDraft }
/** `basedOn` is the version that the page showed. Error changed: there is a newer one. */
export interface ChangeSkillRequest { requestId: string; basedOn: number; draft: SkillDraft }
/** `version` is the newest one. When nothing was different, it is the one from before. */
export interface SkillSavedAnswer extends Read { skillId: string; version: number; removed: RemovedCharacters[] }
/** Always makes a new version. Error in_use: its name is taken by now. */
export interface RestoreSkillRequest { requestId: string; basedOn: number; version: number }
/** Tasks that have started keep it. The answer is a RemovedAnswer. */
export interface RemoveSkillRequest { requestId: string }
/** Counts for tasks that start after it. The answer is a SavedAnswer. */
export interface UseSkillRequest extends AgentUse { requestId: string }

/**
 * The first step of an import. It saves nothing. `text` is null when the file is not UTF-8 text or was too large to read.
 * When all files are in one folder, leave the name of that folder out. A single file counts as SKILL.md.
 */
export interface CheckSkillRequest { files: { path: string; size: number; text: string | null }[] }
export interface CheckSkillAnswer extends Read {
  /** What would be saved, SKILL.md first. Send exactly these texts to /api/skills/import. */
  files: SizedFile[]
  removed: RemovedCharacters[]
  /** `why` is a few plain words, such as "not a text file". */
  leftOut: { path: string; why: string }[]
  /** `blocks`: it cannot be saved like this. */
  problems: { path: string; text: string; blocks: boolean }[]
  needs: SkillNeed[]
  /** Null while SKILL.md cannot be read. */
  skill: { name: string; description: string; settings: SkillSetting[] } | null
  /** The skill that has this name now. The import becomes its next version. */
  existing: { id: string; name: string; version: number } | null
}
/** `basedOn` is the version of `existing`, or null when there was none. Refused when anything would still be cleaned or left out. */
export interface ImportSkillRequest { requestId: string; basedOn: number | null; files: SkillFile[] }

// Changes. `requestId` is made by the browser, once for each thing the owner does (crypto.randomUUID()).
// The same id sent again changes nothing and gets the first answer.

export interface PostRequest { requestId: string; text: string }
/**
 * `delivery` says whether an agent will read it. `delivered` is true in the project chat when the coordinator will, and
 * false in a thread, where nobody has read it yet.
 */
export interface PostAnswer extends Read { postId: string; delivered: boolean; delivery: 'waiting' | 'none' }
export interface AnswerRequest { requestId: string; answer: string }
export interface AnswerAnswer extends Read { answered: true }
export interface StopRequest { requestId: string }
/** `stopped` is false when the task had already ended; `state` says how. */
export interface StopAnswer extends Read { stopped: boolean; state: TaskState }

/** For a whole request with all its open tasks. `stopped` is false when it had already ended. */
export interface StopRequestAnswer extends Read { stopped: boolean; state: Exclude<RequestState, 'waiting'> }

export interface NewProjectRequest { requestId: string; /** 1 to 100 characters. */ name: string; /** Up to 4,000 characters; may be empty. */ goal: string }
export interface NewProjectAnswer extends Read { projectId: string }

// Settings: keys. No answer ever holds a key or a part of one.

/** Only what is not an AI provider. Those have their keys under Settings, AI models. */
export type KeyName = 'tavily'
/** "unclear": the service answered something else. "unreachable": no answer came. */
export type KeyTestResult = 'works' | 'refused' | 'unclear' | 'unreachable'
export interface KeyInfo {
  name: KeyName
  usedFor: string
  /** What a test does and what it costs. */
  testNote: string
  saved: boolean
  addedAt: number | null
  /** Read when the page loads. No live event comes for it. */
  lastUsedAt: number | null
  lastTest: { at: number; result: KeyTestResult } | null
}
export interface KeysAnswer extends Read { keys: KeyInfo[] }
export interface SaveKeyRequest { requestId: string; key: string }
export interface SaveKeyAnswer extends Read { saved: true }
export interface TestKeyRequest { requestId: string }
export interface TestKeyAnswer extends Read { result: KeyTestResult }
export interface RemoveKeyRequest { requestId: string }
/** `removed` is false when there was none. */
export interface RemoveKeyAnswer extends Read { removed: boolean }

// Settings: AI providers and models. No answer ever holds a key or a part of one.

export type ProviderFormat = 'openai' | 'anthropic'
/** The header that carries the key: "Authorization: Bearer" or "x-api-key". */
export type KeyHeader = 'bearer' | 'x-api-key'
export interface ProviderInfo {
  id: string
  name: string
  format: ProviderFormat
  address: string
  keyHeader: KeyHeader
  /** "none": it was saved without one, such as a service on this machine. "removed": the owner took it away, so nothing works until there is one. */
  key: 'saved' | 'none' | 'removed'
  keyAddedAt: number | null
  /** Read when the page loads. No live event comes for it. */
  keyUsedAt: number | null
}

/** In micro-dollars for a million tokens. `cacheWrite` is only for a service that takes money for writing its cache. */
export interface ModelPrice { input: number; cachedInput: number; cacheWrite: number | null; output: number }
export type Effort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
/**
 * Of one tiny real call with one tool. "works": the tool was used. no_tools and always_thinks: it answers, but cannot be an agent.
 * address: nothing is there. other: something answers, but not in this format, or it refuses the request.
 */
export type ModelTestResult = 'works' | 'no_tools' | 'always_thinks' | 'too_long' | 'key' | 'credit' | 'model' | 'address' | 'busy' | 'failing' | 'unreachable' | 'other'
/**
 * What came back when the model was shown a picture. answered: `said` is its answer. refused: the service turned the picture
 * down. no_answer: neither, such as a broken connection. `said` is short, from outside, and never has the key in it.
 */
export interface PictureTest { kind: 'answered' | 'refused' | 'no_answer'; status: number | null; said: string | null }
export interface ModelInfo {
  id: string
  providerId: string
  /** The id that the service knows. */
  model: string
  name: string
  contextTokens: number
  maxOutputTokens: number
  /** Null: no price for each call, such as a plan or a model on this machine. */
  price: ModelPrice | null
  effort: Effort | null
  /** More fields for each request, as JSON. "{}" when there are none. */
  extra: string
  /** Only for the Anthropic format. */
  promptCache: boolean
  /** The test finds it out, or the first picture of the Designer. */
  readsPictures: 'yes' | 'no' | 'unknown'
  /** Null until it was tried. */
  pictureTest: PictureTest | null
  /** What the test found out about the service. Null until a test worked. */
  found: { answerLimit: 'max_tokens' | 'max_completion_tokens'; usageAsked: boolean; reportsUsage: boolean } | null
  /** `status` is the number that the service answered with, when it refused. */
  lastTest: { at: number; result: ModelTestResult; status: number | null } | null
  /** It failed, so new tasks that have a backup start with that one until then. No live event comes when the time is over. */
  rest: { until: number; reason: SwitchReason } | null
}
/**
 * `backup` is the choice: "same" as everyone, "none" or the id of a model. `backupNow` is the model that it leads to. When
 * there is none, `noBackup` says why: "none" was chosen, or it would be the "first" model itself.
 */
export interface BackupInfo { backup: string; backupNow: string | null; noBackup: 'none' | 'first' | null }
/** Who thinks with what. `choice` is null for the default model. The coordinator is the first one. */
export interface ModelUse extends BackupInfo { agent: { id: string; name: string }; choice: string | null }
export interface ModelsAnswer extends Read { providers: ProviderInfo[]; models: ModelInfo[]; defaultModel: string | null; /** The backup for everyone. Null: none. */ defaultBackup: string | null; uses: ModelUse[] }

export interface ProviderFields { name: string; format: ProviderFormat; address: string; keyHeader: KeyHeader }
export interface ModelFields {
  model: string; name: string; contextTokens: number; maxOutputTokens: number
  /** Must be given: null says that there is no price for each call. */
  price: ModelPrice | null
  effort: Effort | null; extra: string; promptCache: boolean
}
/** `key` may be empty. With `model` both are saved in one step. The first model becomes the default for all. */
export interface NewProviderRequest { requestId: string; provider: ProviderFields; key: string; model?: ModelFields }
export interface NewProviderAnswer extends Read { providerId: string; modelId: string | null }
/** Without `key` the saved one stays. A new address or format needs it again. */
export interface ChangeProviderRequest { requestId: string; provider: ProviderFields; key?: string }
export interface NewModelRequest { requestId: string; providerId: string; model: ModelFields }
export interface NewModelAnswer extends Read { modelId: string }
export interface ChangeModelRequest { requestId: string; model: ModelFields }
/** `agentId` null is the default for all. `modelId` null gives an agent the default again. Counts from the next model call. */
export interface ChooseModelRequest { requestId: string; agentId: string | null; modelId: string | null }
/**
 * `agentId` null is the backup for everyone, a model or "none". For an agent it can also be "same". Counts from the next model
 * call. Error bad_input: it is the first model of this agent, or it cannot be an agent.
 */
export interface ChooseBackupRequest { requestId: string; agentId: string | null; backup: string }
export interface SavedAnswer extends Read { saved: true }
export interface RemovedAnswer extends Read { removed: true }
export interface TestModelAnswer extends Read { result: ModelTestResult; status: number | null }

// Settings: limits

export interface LimitValues {
  /** For one task. A change counts for new tasks. */
  taskMs: number
  taskTokens: number
  taskMicros: number
  /** For everything in one day. Counts at once. */
  dayMicros: number
  /** Runs that may work at the same time. Counts at once; a run that works is never cut for it. */
  atOnce: number
  /** Such as Asia/Jakarta. A day starts at midnight there. */
  timeZone: string
}
export interface LimitsAnswer extends Read {
  limits: LimitValues
  /** The smallest and the largest value that is accepted. */
  bounds: Record<Exclude<keyof LimitValues, 'timeZone'>, { min: number; max: number }>
  /** `limitMicros` is the day limit with what the owner added for today. */
  today: { day: string; spentMicros: number; limitMicros: number; measured: Measured }
}
/** Only the values to change. */
export interface ChangeLimitsRequest { requestId: string; limits: Partial<LimitValues> }
export interface ChangeLimitsAnswer extends Read { limits: LimitValues }

// Settings: spend. Money in micro-dollars.

export interface SpendSum {
  /** Model calls that were billed or may have been. Refused calls are not in here. */
  calls: number
  /** The real cost, from the numbers of the service. Compare this with its own page. */
  settledMicros: number
  /** The highest possible cost of calls that run now, or whose numbers never came. */
  reservedMicros: number
  measured: Measured
  tokensIn: number
  /** A part of `tokensIn`. */
  tokensCached: number
  tokensOut: number
}
export interface SpendAnswer extends Read {
  timeZone: string
  /** The last 30 days, today last, also those without a call. */
  days: (SpendSum & { day: string })[]
  /** The same 30 days, the most expensive first. */
  agents: (SpendSum & { agent: AgentInfo })[]
  models: (SpendSum & { model: string })[]
  /** This month in the owner's time zone. `credits` are those of Tavily, with one for each search without a known number. */
  webSearch: { month: string; service: SearchServiceName; searches: number; pages: number; credits: number }
}

// Plugins

/** Who finds the pages for Web search. "searxng" is a server of the owner himself and needs no key. */
export type SearchServiceName = 'searxng' | 'tavily'
/**
 * json_off: SearXNG does not give JSON. blocked: it answers, but its search engine gives nothing. busy: too many requests.
 * failing: an error inside the service. unreachable: no answer came. not_searxng: something else answers there.
 */
export type SearchTestResult = 'works' | 'json_off' | 'blocked' | 'busy' | 'failing' | 'unreachable' | 'not_searxng'
export interface ServiceInfo {
  chosen: SearchServiceName
  /** Of SearXNG, also while Tavily is chosen. */
  address: string
  /** The search engines that SearXNG is asked to use. */
  engines: string[]
  needsKey: boolean
  /** Of SearXNG at this address. `results` is how many pages were found. Tavily is tested with its key. */
  lastTest: { at: number; result: SearchTestResult; results: number | null } | null
}

/** What the page of a plugin can be allowed to do with the data of Corpo. */
export type PluginPermission = 'briefs.read' | 'briefs.mark' | 'schedules.read'
/**
 * One thing that the owner allows with the install. Send the ids of all of them with the install. "data" is for the page. A
 * "program" with `tool` is one tool for agents, and a "service" without a key is an address that the tools may reach. Keys,
 * services with a key and programs without `tool` do nothing yet.
 */
export interface PluginAsk { id: string; kind: 'data' | 'service' | 'key' | 'program'; /** What the owner reads. */ text: string; /** The name of the tool, only when this is one. */ tool?: string }
/** A tool that the program of a plugin brings. `name` and `does` stand in plugin.json. `calledAs`: its name for an agent, and in the steps of a run. */
export interface PluginTool { name: string; does: string; calledAs: string }
/** The last thing that went wrong with the program of a plugin, since Corpo started. `log`: the last 8 KB that it wrote, as text of a stranger. */
export interface PluginProblemNote { at: number; text: string; log: string }
/** `canRun` is null until Docker has answered for the first time; the live updates name /api/plugins then. `why`: one sentence when it is false. */
export interface PluginRun { canRun: boolean | null; why: string | null; lastProblem: PluginProblemNote | null }
/** Another plugin. `name` is its id while it is not there. */
export interface PluginNeed { id: string; name: string; reason: string; isThere: boolean }
/** `key`: what the key is called, null when the service needs none. */
export interface PluginService { address: string; reason: string; key: string | null }
export interface PluginProgram { name: string; version: string; reason: string }
/** Only a suggestion, to fill in the form of a new schedule. The time zone and the agent are the choice of the owner. */
export type PluginSchedule = Pick<ScheduleFields, 'title' | 'instructions' | 'time' | 'days' | 'limits'>
/** What only the folder of a plugin can say. For a plugin of Corpo itself all of it is empty, apart from the publisher. */
export interface PluginExtras {
  /** What the plugin says about itself. Nobody checked it. */
  publisher: string | null
  /** Null for a plugin without a page. */
  page: { title: string } | null
  data: { id: PluginPermission; text: string }[]
  /** The tools that its program brings for agents. Empty when it has none, or when Corpo does not start it: `notRun` then says why. */
  ownTools: PluginTool[]
  /** Everything to allow, with what is in `data`. */
  asks: PluginAsk[]
  needs: PluginNeed[]
  services: PluginService[]
  programs: PluginProgram[]
  schedule: PluginSchedule | null
  /** Parts of the plugin that Corpo never starts, one sentence each. */
  notRun: string[]
  /** What was left out or ignored, one sentence each, such as a skill that cannot be read. */
  notes: string[]
}

/** Who brought it: Corpo with its catalogue, or the owner with a file. Nobody checked what came from a file. */
export type PluginOrigin = 'catalogue' | 'file'
/** About the package that waits for the install. All of it is null when none waits. */
export interface PluginPackage {
  /** As the browser called it, cleaned and cut to 100 characters. */
  fileName: string | null
  waitingSince: number | null
  /** Whether its version is older than the installed one. Null also when none is installed, or when the two cannot be compared. */
  isOlder: boolean | null
}

export interface PluginInfo extends PluginExtras, PluginPackage {
  /** Where the installed one came from. Null for a plugin of Corpo itself. */
  origin: PluginOrigin | null
  /** "installed": it came as a folder or as a file. `tools` and `access` are empty: its tools are in `ownTools`, and `agents` is empty when it has none. */
  kind: 'corpo' | 'installed'
  /** Its skills that are still there. `canRemove`: it came with this plugin and no other one brings it, so it can be removed together with the plugin. */
  skills: { id: string; name: string; version: number; changedByYou: boolean; canRemove: boolean }[]
  /** Set while other files wait than the ones installed: in the catalogue, or in a package when it came from a file. `newAsks`: what was not allowed yet. */
  update: { version: string; newAsks: PluginAsk[] } | null
  /** The first install, not the last update. Null for a plugin of Corpo itself. */
  installedAt: number | null
  /** Whether its own tools can run now. Null for a plugin without them. */
  run: PluginRun | null
  id: string
  name: string
  version: string
  about: string
  tools: { name: string; does: string }[]
  access: { kind: 'web' | 'files' | 'key'; text: string }[]
  secret: { name: KeyName; saved: boolean } | null
  /** Null for a plugin that does not search. */
  service: ServiceInfo | null
  /** Every agent that can get access. A change counts from the next model call. */
  agents: { id: string; name: string; about: string; allowed: boolean }[]
}
export interface PluginsAnswer extends Read { plugins: PluginInfo[] }
export interface PluginAccessRequest { requestId: string; agentId: string; allowed: boolean }
export interface PluginAccessAnswer extends Read { allowed: boolean }
/** Counts from the next search. Without `address` the saved one stays. */
export interface ChangeServiceRequest { requestId: string; service: SearchServiceName; address?: string }
export interface ChangeServiceAnswer extends Read { service: SearchServiceName; address: string }
/** One real search with a fixed word, at the saved address. Only for SearXNG. */
export interface TestServiceRequest { requestId: string }
export interface TestServiceAnswer extends Read { result: SearchTestResult; results: number | null }

/**
 * POST /api/plugins/:id/try starts the program of a plugin once, asks for its tools and ends it. It can take a minute. That it does
 * not work is an answer too. Errors: not_found when it is not installed, bad_input when it has no tools that Corpo can run.
 */
export interface TryPluginRequest { requestId: string }
export interface TryPluginAnswer extends Read {
  works: boolean
  /** One plain sentence when it does not work. */
  why: string | null
  /** Those of plugin.json. `takes`: the form of its input, as agents get it. Its texts are from the plugin. */
  tools: { name: string; does: string; works: boolean; why: string | null; takes: object | null }[]
  /** Tools that the program offers and plugin.json does not name. No agent gets them. */
  others: string[]
  /** From the start until its tools were known. */
  ms: number | null
  /** The last 8 KB that it wrote for its maker. Show it as text. */
  log: string
}

// Containers. Tools of plugins run only in Docker.

/** GET /api/containers. Docker is asked at most every 10 seconds. */
export interface ContainersAnswer extends Read {
  /** Docker is on this computer. */
  isThere: boolean
  runs: boolean
  /** The image that the tools run in is downloaded. */
  hasImage: boolean
  /** All three. */
  canRun: boolean
  /** The first thing that is missing, as one sentence. */
  why: string | null
  /** `bytes`: what the download takes. */
  image: { name: string; bytes: number }
  /** The last one since Corpo started. `done` of `total` parts are there; `total` is 0 until Docker has told it. */
  download: { state: 'running' | 'done' | 'failed'; startedAt: number; done: number; total: number; problem: string | null } | null
  checkedAt: number
}
/**
 * POST /api/containers/image downloads the image. `started` is false when a download is on its way already. The live updates name
 * /api/containers while it goes on. Error not_allowed: Docker is missing or does not run. It can be sent again after a failure.
 */
export interface DownloadImageRequest { requestId: string }
export interface DownloadImageAnswer extends Read { started: boolean }

// The catalogue: the folders and the waiting packages that can be installed.

/**
 * What the install does with a skill. add: it is new. change: a skill with this name exists and gets a new version. same: it has
 * this text already. keep: the owner changed it, and the update has nothing new for it, so it stays as it is.
 */
export interface PluginSkillCheck {
  /** In the plugin. The owner can have given another name to `existing`. */
  name: string
  description: string
  existing: { id: string; name: string; version: number } | null
  /** Since the install. The install then replaces his text only when `will` is "change", and his version stays in the history. */
  changedByYou: boolean
  will: 'add' | 'change' | 'same' | 'keep'
  /** Only in a package from a file: the install replaces a text that is not from this plugin, so `replace` must have `name`. */
  needsYes: boolean
}
export interface CataloguePlugin extends PluginExtras, PluginPackage {
  /** "file": a package that waits. Else a folder of Corpo. */
  origin: PluginOrigin
  id: string
  name: string
  /** May be empty. */
  version: string
  about: string
  state: 'ready' | 'installed' | 'update' | 'damaged'
  /**
   * Why it is damaged. An installed one goes on working. With the state "installed": why Corpo offers no update, because the
   * owner installed another plugin with this name from a file. Then the entry is as empty as a damaged one.
   */
  problem: string | null
  /** Null while it is damaged. Then everything else about the folder is empty too. */
  checksum: string | null
  installed: { version: string; at: number } | null
  /** All of `asks` when it is not installed. For an update only what was not allowed yet. */
  newAsks: PluginAsk[]
  skills: PluginSkillCheck[]
}
/** By id. */
export interface CatalogueAnswer extends Read { plugins: CataloguePlugin[] }
/**
 * For an install and for an update. All of it is what the page showed: `access` the ids of all `asks`, also of the old ones, and for
 * each skill the version of `existing`, or null. Error changed: something is different now, and nothing happened. Error
 * bad_input: the folder is damaged. A package from a file is installed in the same way, and then waits no longer. `replace`: the
 * names of the skills with `needsYes` whose text may be replaced. Error would_replace: one is missing there, the message names
 * it, and nothing happened. Error in_use: the folder of Corpo cannot take the place of a plugin from a file.
 */
export interface InstallPluginRequest { requestId: string; version: string; checksum: string; access: string[]; skills: { name: string; basedOn: number | null }[]; replace?: string[] }
export interface InstallPluginAnswer extends Read { version: string }
/** `withSkills` removes those with `canRemove` too. Briefs and schedules always stay. */
export interface RemovePluginRequest { requestId: string; withSkills: boolean }
export interface RemovePluginAnswer extends Read { removed: true; /** The names of the skills that went too. */ skills: string[] }

// Packages: plugins from a file. One waits for 7 days, and nothing of it runs. The id is the one of the plugin.

/**
 * POST /api/packages?requestId=...&fileName=... with the .zip file as the body and the type application/zip, up to 6 MB. A newer
 * package of the same plugin takes the place of the one that waits. Errors: bad_input with the file and the reason, too_large,
 * too_many_waiting when 10 wait already, not_zip for another type.
 */
export interface UploadPackageAnswer extends Read { id: string; checksum: string }
/**
 * POST /api/packages/:id/discard. `checksum`: of the package that the page showed, null for a damaged one. Error changed: another
 * one waits now, and it stays. Error not_found: it does not wait any more.
 */
export interface DiscardPackageRequest { requestId: string; checksum?: string | null }
export interface DiscardPackageAnswer extends Read { discarded: true }
/** GET /api/packages/:id/skills. Every text is from a stranger. Show it as text, never as HTML or Markdown. `checksum`: of the package, as in the catalogue. */
export interface PackageSkillsAnswer extends Read { checksum: string; skills: PackageSkill[] }
export interface PackageSkill extends Omit<PluginSkillCheck, 'existing'> {
  /** SKILL.md first. */
  files: PackageSkillFile[]
  /** What the owner has now. */
  existing: { id: string; name: string; version: number; files: SkillFile[] } | null
}
export interface PackageSkillFile {
  path: string
  /** In the package, in bytes. */
  size: number
  /** As the agent would read it, without characters that nobody can see. Null when it is not a text. */
  text: string | null
  /** The install does not take it. `notes` of the plugin say why. */
  leftOut: boolean
}

/** A link for a frame. It works until `until`, and no longer after an update or a remove. */
export interface PluginPageAnswer extends Read { title: string; version: string; url: string; until: number }

/**
 * What the app asks for the page of a plugin. Errors: unknown_tool, not_allowed when the owner did not allow it, too_many_calls after 30
 * calls in 10 seconds, too_large when the answer is over 1 MB. The live updates name /api/plugins/<id>/data when an answer may be different.
 */
export interface PluginCallRequest { tool: keyof PluginData; args?: object }
export interface PluginCallAnswer<T = unknown> extends Read { result: T }
/** The tools with what they take and give. A mark has a request id, as on every other page. */
export interface PluginData {
  /** `after` is the `next` of the page before. `limit` is 1 to 100, and 30 when it is left out. */
  list_briefs: { args: { projectId?: string; after?: string; limit?: number }; result: PluginBriefsData }
  get_brief: { args: { id: string }; result: { brief: BriefInfo } }
  mark_brief: { args: { requestId: string; id: string; mark: BriefMark | null }; result: { saved: true } }
  mark_story: { args: { requestId: string; id: string; nr: number; mark: StoryMark | null }; result: { saved: true } }
  my_schedules: { args: Record<string, never>; result: PluginSchedulesData }
}
/** Newest first. `next` is null on the last page. */
export interface PluginBriefsData { briefs: { id: string; title: string; day: string; createdAt: number; projectId: string; projectName: string; mark: BriefMark | null }[]; next: string | null }
/** Of every agent that has a skill of this plugin switched on. Oldest first. */
export interface PluginSchedulesData {
  schedules: {
    id: string; projectId: string; projectName: string; title: string
    /** paused: Corpo switched it off after three bad days. */
    state: 'on' | 'paused' | 'off'
    nextAt: number | null
    /** `lateMs` is null when nothing was planned or started. */
    lastRun: (Pick<ScheduleRunInfo, 'result' | 'plannedAt' | 'startedAt'> & { lateMs: number | null; threadId: string | null }) | null
  }[]
}

// Briefs

export type BriefMark = 'useful' | 'not useful'
export type StoryMark = 'more' | 'less'
/** Every text is plain. Show it as text, never as HTML or Markdown. */
export interface BriefStory {
  /** From 1, in the order of the brief. */
  nr: number
  title: string
  address: string
  source: string
  text: string
  why: string
  topic: string
  mark: StoryMark | null
}
export interface BriefInfo {
  id: string
  projectId: string
  taskId: string
  threadId: string
  /** The Markdown file of it, for /api/files. */
  versionId: string
  /** Such as 2026-12-31, in the time zone of the limits. */
  day: string
  createdAt: number
  title: string
  /** May be empty. */
  intro: string
  /** May be empty, on a quiet day. */
  stories: BriefStory[]
  /** The feeds that could not be read. */
  failed: { address: string; why: string }[]
  mark: BriefMark | null
}
/** The newest 30, newest first. */
export interface BriefsAnswer extends Read { briefs: BriefInfo[] }
export interface BriefAnswer extends Read { brief: BriefInfo }
/** Null takes the mark back. The answer is a SavedAnswer. */
export interface MarkBriefRequest { requestId: string; mark: BriefMark | null }
export interface MarkStoryRequest { requestId: string; mark: StoryMark | null }

// Schedules. At its time a schedule starts one task for its agent, without the Coordinator.

export interface ScheduleFields {
  /** Not the Coordinator and not the Designer. */
  agentId: string
  /** One line, 1 to 120 characters. The task gets the same title. */
  title: string
  /** 1 to 4,000 characters. They count as the owner's own words, so an address in them may be opened. */
  instructions: string
  /** "HH:MM", from 00:00 to 23:59. */
  time: string
  /** 1 to 7, Monday is 1. At least one. */
  days: number[]
  /** Such as Asia/Jakarta. */
  timeZone: string
  /** For each of its tasks, in place of those of the agent. Tokens are as for the agent. The bounds are those of /api/limits for a task. */
  limits: { ms: number; micros: number }
}
export interface ScheduleRunInfo {
  /** The day that it used up, such as 2026-12-31, in the time zone it had then. Null for "run now". */
  day: string | null
  /** Null for "run now". */
  plannedAt: number | null
  /** When the task was made. Null when there is none. It can wait in the queue after that. */
  startedAt: number | null
  /** open: its task is neither done nor stopped. left out: an earlier task was still open. not started: its agent was paused or gone. */
  result: 'open' | 'done' | 'stopped' | 'left out' | 'not started'
  /** One sentence, for "left out" and "not started". */
  reason: string | null
  /** Cost and time are in `used`, as in TaskInfo. */
  task: { taskId: string; threadId: string; state: TaskState; used: TaskInfo['used']; runningSince: number | null } | null
}
export interface ScheduleInfo extends ScheduleFields {
  id: string
  version: number
  /** Null when it was removed. */
  agent: AgentInfo | null
  /** Nothing starts while its agent is paused. */
  agentPaused: boolean
  on: boolean
  /** Corpo switched it off after three days in a row that did not end well. `why` names them. Switching on clears it. */
  paused: { at: number; why: string } | null
  createdAt: number
  /** Who made it. */
  by: string | null
  /** Null while it is off or paused. In the past for at most a minute, until the next check starts it. */
  nextAt: number | null
  /**
   * For a month of 30 days. `runs` is the most that its days can give. `highestMicros` is its money limit times the runs, so
   * without "More time". `expectedMicros` is the average of its last 10 done tasks times the runs, and null before the first.
   * Both are null when the model of its agent has no price: then nobody can know the cost. `dayLimitMicros` is the limit of a
   * day for everything in Corpo, from the settings.
   */
  forecast: { runs: number; highestMicros: number | null; expectedMicros: number | null; dayLimitMicros: number }
  /** The last 14, newest first. */
  runs: ScheduleRunInfo[]
}
/** Oldest first. */
export interface SchedulesAnswer extends Read { schedules: ScheduleInfo[] }
/** It is off until it is switched on. */
export interface NewScheduleRequest extends ScheduleFields { requestId: string }
export interface NewScheduleAnswer extends Read { scheduleId: string }
/** All fields. `basedOn` is the version that the page showed. Error changed: there is a newer one. A task that runs keeps what it has. */
export interface ChangeScheduleRequest extends ScheduleFields { requestId: string; basedOn: number }
export interface ScheduleSavedAnswer extends Read { version: number }
/** Switched on after the time of today, it starts on its next day. */
export interface SwitchScheduleRequest { requestId: string; on: boolean }
export interface SwitchScheduleAnswer extends Read { on: boolean }
/** Also while it is off. It does not use up the day. Error in_use: the last run is still open. Error bad_input: the agent is paused or gone. */
export interface RunScheduleRequest { requestId: string }
export interface RunScheduleAnswer extends Read { taskId: string; threadId: string }
/** Its tasks stay. The answer is a RemovedAnswer. */
export interface RemoveScheduleRequest { requestId: string }

// Live updates: the data of a "change" event. A "reset" event has no ids: load everything again.

export interface LiveChange {
  id: string
  at: number
  type: string
  projectId: string | null
  threadId: string | null
  taskId: string | null
  runId: string | null
  /** The addresses whose answer may be different now. */
  changed: string[]
}
