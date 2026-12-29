// Type-only stand-in for the `ai` package. Nothing here reaches the bundle.
type State
  = | 'input-streaming' | 'input-available' | 'approval-requested' | 'approval-responded'
    | 'output-available' | 'output-error' | 'output-denied'

export interface ToolUIPart { type: string, state: State }
export interface DynamicToolUIPart { type: 'dynamic-tool', state: State }
export interface UIMessage { role: 'system' | 'user' | 'assistant' }
export type ChatStatus = 'submitted' | 'streaming' | 'ready' | 'error'
export interface FileUIPart { type: 'file', url: string, mediaType: string, filename?: string }
export interface SourceDocumentUIPart { type: 'source-document', sourceId: string, mediaType: string, title: string, filename?: string }
