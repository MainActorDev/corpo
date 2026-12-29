<script setup lang="ts">
import { AlertCircleIcon, BellIcon, BrainCircuitIcon, Building2Icon, ChevronRightIcon, GaugeIcon, KeyRoundIcon, PaletteIcon, ServerIcon, UserRoundIcon } from '@lucide/vue'
import { computed } from 'vue'
import BackBar from '../shell/BackBar.vue'
import { phone } from '../size'
import { brokenModels, server, settings } from '../state'
import CompanyPart from './settings/CompanyPart.vue'
import LimitsPart from './settings/LimitsPart.vue'
import LookPart from './settings/LookPart.vue'
import ModelsPart from './settings/ModelsPart.vue'
import NoticesPart from './settings/NoticesPart.vue'
import ProfilePart from './settings/ProfilePart.vue'
import SecretsPart from './settings/SecretsPart.vue'
import ServerPart from './settings/ServerPart.vue'

const props = defineProps<{ section?: string }>()
const parts = computed(() => [
  { id: 'profile', name: 'Profile and sign-in', icon: UserRoundIcon, view: ProfilePart, note: settings.twoStep ? 'Two-step on' : 'Two-step off' },
  { id: 'company', name: 'Company', icon: Building2Icon, view: CompanyPart, note: '' },
  { id: 'models', name: 'AI models', icon: BrainCircuitIcon, view: ModelsPart, note: brokenModels.value.length ? '1 is off' : 'Connected' },
  { id: 'limits', name: 'Limits', icon: GaugeIcon, view: LimitsPart, note: '' },
  { id: 'notifications', name: 'Notifications', icon: BellIcon, view: NoticesPart, note: '' },
  { id: 'secrets', name: 'Secrets', icon: KeyRoundIcon, view: SecretsPart, note: '' },
  { id: 'appearance', name: 'Appearance', icon: PaletteIcon, view: LookPart, note: '' },
  { id: 'server', name: 'Server', icon: ServerIcon, view: ServerPart, note: settings.server.newer ? 'Update ready' : 'Up to date' },
])
const open = computed(() => parts.value.find(p => p.id === props.section) ?? (phone.value ? undefined : parts.value[0]))
</script>

<template>
  <main class="flex flex-col" data-name="Settings">
    <BackBar :title="phone && open ? open.name : 'Settings'" :back="phone && open ? '/settings' : ''" :back-name="phone && open ? 'Back to Settings' : 'Back'" />
    <div v-if="phone && !open" class="flex-1 overflow-y-auto px-3 py-4" data-name="Sections">
      <ul class="divide-y">
        <li v-for="p in parts" :key="p.id"><RouterLink :to="`/settings/${p.id}`" class="flex h-15 items-center gap-4 rounded-md px-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent"><component :is="p.icon" class="size-5 text-muted-foreground" /><span class="flex-1">{{ p.name }}</span><span class="text-muted-foreground text-sm">{{ p.note }}</span><ChevronRightIcon class="size-4 text-muted-foreground" /></RouterLink></li>
      </ul>
      <p class="mt-6 flex items-center gap-2 px-2 text-muted-foreground text-sm"><ServerIcon class="size-4" />{{ server }}</p>
    </div>
    <div v-else class="flex min-h-0 flex-1">
      <nav v-if="!phone" class="w-64 shrink-0 border-r bg-muted/30 px-3 py-5 max-lg:w-54" aria-label="Settings" data-name="Sections">
        <RouterLink v-for="p in parts" :key="p.id" :to="`/settings/${p.id}`" :aria-current="open?.id === p.id ? 'page' : undefined" :class="['mb-0.5 flex h-10 items-center gap-3 rounded-lg px-3 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', open?.id === p.id ? 'bg-background font-medium shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground']"><component :is="p.icon" class="size-4" /><span class="flex-1">{{ p.name }}</span><span v-if="p.id === 'models' && brokenModels.length" class="flex items-center gap-1 font-normal text-xs"><AlertCircleIcon class="size-3.5 text-orange-600 dark:text-orange-400" />1 is off</span></RouterLink>
      </nav>
      <div class="flex-1 overflow-y-auto" data-name="Section">
        <div class="mx-auto max-w-3xl px-4 pt-6 pb-16 md:px-10 md:pt-9"><component :is="open!.view" /></div>
      </div>
    </div>
  </main>
</template>
