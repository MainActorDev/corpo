// Everything the API sends and takes. Types only, so the web app can use this file as it is.
// Ids are texts, times are milliseconds since 1970, money is in micro-dollars (a millionth of a dollar).

export type ErrorCode =
  | 'not_signed_in' | 'wrong_sign_in' | 'no_account' | 'too_many_tries'
  | 'cross_origin' | 'not_json' | 'wrong_host' | 'bad_input' | 'too_large' | 'not_found'
  | 'already_answered' | 'request_id_used' | 'too_many_streams' | 'internal'

/** Every answer with a status of 400 or more. The message is plain English and may be shown. */
export interface ApiError { error: ErrorCode; message: string }

/** The number of the last event that this answer includes. Live events up to it are already in the answer. */
export interface Read { asOf: string }

// Account

export interface SignInRequest { name: string; password: string; /** Six digits, or a backup code. */ code: string }
export interface SignInAnswer { name: string }
export type Me =
  | { signedIn: false; hasAccount: boolean }
  | { signedIn: true; name: string; sessionId: string; backupCodesLeft: number; asOf: string }

export interface SessionInfo { id: string; device: string; createdAt: number; lastSeenAt: number; expiresAt: number; current: boolean }
export interface SessionsAnswer extends Read { sessions: SessionInfo[] }
export interface EndedAnswer { /** How many sessions ended. */ ended: number }

// Work

export type TaskState = 'waiting' | 'queued' | 'working' | 'needs_you' | 'stopped' | 'done'
export interface AgentInfo { id: string; name: string; model: string }
export interface Amounts { ms: number; tokens: number; costMicros: number }

export interface TaskInfo {
  id: string
  threadId: string
  title: string
  state: TaskState
  agent: AgentInfo
  /** The tasks whose files this one needs. `arrived` once their files were handed over. */
  waitsFor: { taskId: string; threadId: string; title: string; state: TaskState; arrived: boolean }[]
  /** Saved so far. While `runningSince` is set, add the time since then to `ms`. A model call counts its highest possible cost until its answer is in. */
  used: Amounts
  limit: Amounts
  /** Set only while this server really works on the task. */
  runningSince: number | null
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
  state: StepState
  startedAt: number
  /** Null while it runs, for an open question, and when a cut step has no known end. */
  endedAt: number | null
  /** For kind "model". */
  usage: { tokens: number; tokensIn: number | null; tokensCached: number | null; tokensOut: number | null; costMicros: number; /** The real numbers are not known, so these are the highest possible ones. */ reserved: boolean } | null
}

export interface Step extends StepLine {
  /** The file version that a write_file or read_file step touched, when it is known for certain. */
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
  /** "agent": any text answers it, the choices are suggestions. "engine": the answer must be the id of a choice. */
  kind: 'agent' | 'engine'
  /** agent, time, tokens, money, day, no_progress, no_hand_in, provider, config, no_model or internal. */
  reason: string
  text: string
  choices: { id: string; label: string }[]
  createdAt: number
}

export interface FileInfo { versionId: string; path: string; version: number; size: number; createdAt: number }
export interface InputInfo extends FileInfo { fromTaskId: string; fromThreadId: string; arrivedAt: number }

export interface PostInfo {
  id: string
  author: 'owner' | 'agent'
  agent: AgentInfo | null
  text: string
  createdAt: number
  /** "waiting": the agent reads it after its current step. "delivered": it did. "none": it is only saved. */
  delivery: 'waiting' | 'delivered' | 'none'
}

export interface ProjectLine {
  id: string
  name: string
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
  project: { id: string; name: string; createdAt: number; chatThreadId: string }
  /** Without the project chat, oldest first. */
  threads: ThreadLine[]
}
export interface PostsAnswer extends Read { threadId: string; posts: PostInfo[] }

export interface ThreadAnswer extends Read {
  project: { id: string; name: string }
  thread: { id: string; title: string; createdAt: number; isProjectChat: boolean }
  task: (TaskInfo & { instructions: string }) | null
  inputs: InputInfo[]
  /** Every version this task saved, oldest first. */
  files: FileInfo[]
  posts: PostInfo[]
  question: QuestionInfo | null
  steps: Step[]
}
export interface QuestionsAnswer extends Read { questions: QuestionInfo[] }

// Changes. `requestId` is made by the browser, once for each thing the owner does (crypto.randomUUID()).
// The same id sent again changes nothing and gets the first answer.

export interface PostRequest { requestId: string; text: string }
/** `delivered` is true once an agent has read it, so it is always false here; `delivery` says whether one will. */
export interface PostAnswer extends Read { postId: string; delivered: false; delivery: 'waiting' | 'none' }
export interface AnswerRequest { requestId: string; answer: string }
export interface AnswerAnswer extends Read { answered: true }
export interface StopRequest { requestId: string }
/** `stopped` is false when the task had already ended; `state` says how. */
export interface StopAnswer extends Read { stopped: boolean; state: TaskState }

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
