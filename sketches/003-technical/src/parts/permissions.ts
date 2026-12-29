import type { Permission } from '../state'
import { BanIcon, CheckIcon, HandIcon } from '@lucide/vue'

export const permissions: { id: Permission, word: string, icon: typeof CheckIcon, tint: string, says: string }[] = [
  { id: 'allow', word: 'Allow', icon: CheckIcon, tint: 'text-ok', says: 'Runs without asking' },
  { id: 'ask', word: 'Ask', icon: HandIcon, tint: 'text-ask', says: 'Waits for your answer' },
  { id: 'deny', word: 'Deny', icon: BanIcon, tint: 'text-bad', says: 'Never runs' },
]
export const lookOfPermission = (p: Permission) => permissions.find(x => x.id === p)!
