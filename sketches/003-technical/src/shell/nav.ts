import { ActivityIcon, BlocksIcon, Building2Icon, FolderKanbanIcon, HouseIcon, SettingsIcon } from '@lucide/vue'

export const nav = [
  { to: '/home', label: 'Home', icon: HouseIcon },
  { to: '/projects/landing', label: 'Projects', icon: FolderKanbanIcon, match: '/projects' },
  { to: '/company', label: 'Company', icon: Building2Icon },
  { to: '/plugins', label: 'Plugins', icon: BlocksIcon },
  { to: '/activity', label: 'Activity', icon: ActivityIcon },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
]
export const isAt = (path: string, item: { to: string, match?: string }) => path.startsWith(item.match ?? item.to)
