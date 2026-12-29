import type { StepLine } from '../../../../server/src/api-types.ts'
import { CheckCircleIcon, FileIcon, FilePlusIcon, FolderIcon, InfoIcon, MessageCircleQuestionIcon, MessageSquareIcon, UserRoundIcon, WrenchIcon } from '@lucide/vue'

const tools: Record<string, typeof FileIcon> = { list_files: FolderIcon, read_file: FileIcon, write_file: FilePlusIcon, ask_owner: MessageCircleQuestionIcon, hand_in: CheckCircleIcon }
const kinds = { model: MessageSquareIcon, tool: WrenchIcon, owner: UserRoundIcon, question: MessageCircleQuestionIcon, result: CheckCircleIcon, notice: InfoIcon }
export const stepIcon = (s: StepLine) => tools[s.tool ?? ''] ?? kinds[s.kind]
/** What the line says when the step has no text of its own. */
export const stepText = (s: StepLine): string => s.target ?? (s.kind !== 'model' ? '' : s.state === 'running' ? 'Decides what to do next' : s.state === 'failed' ? 'No answer from the model' : 'Answered without words')
