import type { PluginInfo } from '../../../server/src/api-types.ts'
import { FileTextIcon, GlobeIcon, KeyRoundIcon } from '@lucide/vue'

/** What a plugin asks for, as an icon. */
export const accessIcons: Record<PluginInfo['access'][number]['kind'], object> = { web: GlobeIcon, files: FileTextIcon, key: KeyRoundIcon }
