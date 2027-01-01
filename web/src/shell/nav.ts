import { BlocksIcon, Building2Icon, FolderKanbanIcon, HouseIcon, MessageCircleQuestionIcon, SettingsIcon } from '@lucide/vue'

/** The bar at the bottom of a phone. */
export const nav = [
  { to: '/', label: 'Home', icon: HouseIcon },
  { to: '/needs', label: 'Needs you', icon: MessageCircleQuestionIcon },
  { to: '/projects', label: 'Projects', icon: FolderKanbanIcon },
]
/** The rail has room for these too. On a phone they are in the account menu. */
export const more = [
  { to: '/company', label: 'Company', name: 'Company', icon: Building2Icon },
  { to: '/plugins', label: 'Plugins', name: 'Plugins', icon: BlocksIcon },
  { to: '/settings', label: 'Settings', name: 'Settings', icon: SettingsIcon },
]
export const isAt = (path: string, item: { to: string }) => path === item.to || path.startsWith(`${item.to}/`)
