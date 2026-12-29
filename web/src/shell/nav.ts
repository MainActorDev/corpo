import { FolderKanbanIcon, MessageCircleQuestionIcon } from '@lucide/vue'

export const nav = [
  { to: '/needs', label: 'Needs you', icon: MessageCircleQuestionIcon },
  { to: '/projects', label: 'Projects', icon: FolderKanbanIcon },
]
export const isAt = (path: string, item: { to: string }) => path === item.to || path.startsWith(`${item.to}/`)
