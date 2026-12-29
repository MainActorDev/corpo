<script setup lang="ts">
import { BellIcon, BrainCircuitIcon, Building2Icon, ChevronRightIcon, GaugeIcon, KeyRoundIcon, PaletteIcon, ServerIcon, UserRoundIcon } from '@lucide/vue'
import { computed } from 'vue'
import BackBar from '../shell/BackBar.vue'
import { phone } from '../size'
import { brokenModels, company, server, settings, ui } from '../state'
import CompanyPart from './settings/CompanyPart.vue'
import LimitsPart from './settings/LimitsPart.vue'
import LookPart from './settings/LookPart.vue'
import ModelsPart from './settings/ModelsPart.vue'
import NoticesPart from './settings/NoticesPart.vue'
import ProfilePart from './settings/ProfilePart.vue'
import SecretsPart from './settings/SecretsPart.vue'
import ServerPart from './settings/ServerPart.vue'

const props = defineProps<{ section?: string }>()
interface Part { id: string, name: string, icon: object, view: object, note: string, warn?: boolean }
const parts = computed<Part[]>(() => [
  { id: 'profile', name: 'Profile and sign-in', icon: UserRoundIcon, view: ProfilePart, note: settings.twoStep ? '2-step on' : '2-step off' },
  { id: 'company', name: 'Company', icon: Building2Icon, view: CompanyPart, note: company.value },
  { id: 'models', name: 'AI models', icon: BrainCircuitIcon, view: ModelsPart, note: brokenModels.value.length ? '1 is off' : `${settings.models.length} connected`, warn: brokenModels.value.length > 0 },
  { id: 'limits', name: 'Limits', icon: GaugeIcon, view: LimitsPart, note: `${settings.perDay} min a day` },
  { id: 'notifications', name: 'Notifications', icon: BellIcon, view: NoticesPart, note: settings.quiet ? 'Quiet at night' : '' },
  { id: 'secrets', name: 'Secrets', icon: KeyRoundIcon, view: SecretsPart, note: String(settings.secrets.length) },
  { id: 'appearance', name: 'Appearance', icon: PaletteIcon, view: LookPart, note: ui.dark ? 'Dark' : 'Light' },
  { id: 'server', name: 'Server', icon: ServerIcon, view: ServerPart, note: settings.server.newer ? `${settings.server.newer} ready` : settings.server.version },
])
const open = computed(() => parts.value.find(p => p.id === props.section) ?? (phone.value ? undefined : parts.value[0]))
</script>

<template>
  <main class="flex flex-col" data-name="Settings">
    <BackBar :title="phone && open ? open.name : 'Settings'" :back="phone && open ? '/settings' : ''" :back-name="phone && open ? 'Back to Settings' : 'Back'" />
    <div v-if="phone && !open" class="flex-1 overflow-y-auto" data-name="Sections">
      <ul class="divide-y divide-border/60 border-b">
        <li v-for="p in parts" :key="p.id"><RouterLink :to="`/settings/${p.id}`" class="flex h-12 items-center gap-3 px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent"><component :is="p.icon" class="size-4 text-muted-foreground" /><span class="flex-1">{{ p.name }}</span><span :class="['text-xs', p.warn ? 'text-ask' : 'text-muted-foreground']">{{ p.note }}</span><ChevronRightIcon class="size-3.5 text-muted-foreground" /></RouterLink></li>
      </ul>
      <p class="data flex items-center gap-2 px-4 py-3 text-muted-foreground"><ServerIcon class="size-3.5" />{{ server }}</p>
    </div>
    <div v-else class="flex min-h-0 flex-1">
      <nav v-if="!phone" class="w-64 shrink-0 border-r bg-inset p-2 max-lg:w-48" aria-label="Settings" data-name="Sections">
        <RouterLink v-for="p in parts" :key="p.id" :to="`/settings/${p.id}`" :aria-current="open?.id === p.id ? 'page' : undefined" :class="['flex h-8 items-center gap-2.5 rounded-sm px-2 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', open?.id === p.id ? 'bg-foreground/10 font-medium' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground']"><component :is="p.icon" class="size-3.5 shrink-0" /><span class="shrink-0">{{ p.name }}</span><span :class="['ml-auto truncate font-normal text-xs max-lg:hidden', p.warn ? 'text-ask' : 'text-muted-foreground']">{{ p.note }}</span></RouterLink>
      </nav>
      <div class="flex-1 overflow-y-auto" data-name="Section"><component :is="open!.view" /></div>
    </div>
  </main>
</template>
