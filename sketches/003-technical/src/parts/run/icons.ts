import type { Step } from '../../state'
import { AppWindowIcon, BrainIcon, CameraIcon, FileIcon, FilePenLineIcon, FilePlusIcon, FolderIcon, GlobeIcon, ListChecksIcon, MessageSquareIcon, PencilRulerIcon, SearchIcon, TerminalIcon } from '@lucide/vue'

const tools = { read: FileIcon, list: FolderIcon, write: FilePlusIcon, edit: FilePenLineIcon, bash: TerminalIcon, search: SearchIcon, open_page: GlobeIcon, draw: PencilRulerIcon, screenshot: CameraIcon, browser: AppWindowIcon, read_tasks: ListChecksIcon, write_tasks: ListChecksIcon }
export const stepIcon = (s: Step) => s.kind === 'think' ? BrainIcon : s.kind === 'say' ? MessageSquareIcon : tools[s.tool!]
