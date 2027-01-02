import type { Step, StepLine } from '../../../../server/src/api-types.ts'
import { THINKING } from '../../state/format'
import { toolWord } from '../../state/plugin-tools'
import { ArrowRightLeftIcon, CheckCircleIcon, EyeIcon, FileIcon, FilePlusIcon, FolderIcon, GraduationCapIcon, InfoIcon, MessageCircleQuestionIcon, MessageSquareIcon, UserRoundIcon, WrenchIcon } from '@lucide/vue'

const tools: Record<string, typeof FileIcon> = {
  open_skill: GraduationCapIcon, list_files: FolderIcon, read_file: FileIcon, write_file: FilePlusIcon, save_direction: FilePlusIcon, look_at_pages: EyeIcon, ask_owner: MessageCircleQuestionIcon, show_directions: MessageCircleQuestionIcon, hand_in: CheckCircleIcon,
}
const kinds = { model: MessageSquareIcon, tool: WrenchIcon, owner: UserRoundIcon, question: MessageCircleQuestionIcon, result: CheckCircleIcon, notice: InfoIcon }
export const stepIcon = (s: StepLine & Partial<Pick<Step, 'backup'>>) => s.backup ? ArrowRightLeftIcon : tools[s.tool ?? ''] ?? kinds[s.kind]
/** What the line says when the step has no text of its own. */
export const stepText = (s: StepLine): string => s.target ?? (s.kind !== 'model' ? '' : s.state === 'running' ? THINKING : s.state === 'failed' ? 'No answer from the model' : 'Answered without words')
/** One line for a step where there is no room for more. */
export const stepLine = (s: StepLine): string => s.title ?? (s.kind === 'tool' ? `${toolWord(s.tool)} ${s.target ?? ''}`.trim() : stepText(s))
