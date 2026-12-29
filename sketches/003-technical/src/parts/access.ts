import type { Access } from '../state'
import { EyeIcon, GlobeIcon, PencilIcon, PlayIcon, SendIcon } from '@lucide/vue'

/** The icon of each kind of access a plugin can ask for. */
export const accessIcons: Record<Access['kind'], typeof EyeIcon> = { read: EyeIcon, write: PencilIcon, send: SendIcon, web: GlobeIcon, run: PlayIcon }
