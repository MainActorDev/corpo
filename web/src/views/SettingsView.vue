<script setup lang="ts">
import type { KeysAnswer, LimitsAnswer, ModelsAnswer } from '../../../server/src/api-types.ts'
import { BrainCircuitIcon, ChevronRightIcon, GaugeIcon, KeyRoundIcon, PaletteIcon, ServerIcon, UserRoundIcon } from '@lucide/vue'
import { useTitle } from '@vueuse/core'
import { computed } from 'vue'
import { dollars } from '../state/format'
import { useAnswer } from '../state/live'
import { noModel } from '../state/models'
import { dark } from '../state/theme'
import NotFound from '../parts/NotFound.vue'
import BackBar from '../shell/BackBar.vue'
import { phone } from '../size'
import LimitsPart from './settings/LimitsPart.vue'
import LookPart from './settings/LookPart.vue'
import ModelsPart from './settings/ModelsPart.vue'
import ProfilePart from './settings/ProfilePart.vue'
import SecretsPart from './settings/SecretsPart.vue'

const props = defineProps<{ section?: string }>()
interface Part { id: string, name: string, icon: object, view: object, note: string, warn?: boolean }
const keys = useAnswer<KeysAnswer>('/api/keys')
const limits = useAnswer<LimitsAnswer>('/api/limits')
const saved = computed(() => keys.data?.keys.filter(k => k.saved).length ?? 0)
const models = useAnswer<ModelsAnswer>('/api/models')
const nobodyThinks = computed(() => !!models.data && noModel(models.data))
const parts = computed<Part[]>(() => [
  { id: 'profile', name: 'Profile and sign-in', icon: UserRoundIcon, view: ProfilePart, note: '2-step on' },
  { id: 'models', name: 'AI models', icon: BrainCircuitIcon, view: ModelsPart, note: !models.data ? '' : nobodyThinks.value ? 'None yet' : `${models.data.models.length} connected`, warn: nobodyThinks.value },
  { id: 'limits', name: 'Limits', icon: GaugeIcon, view: LimitsPart, note: limits.data ? `$${dollars(limits.data.limits.dayMicros)} a day` : '' },
  { id: 'secrets', name: 'Secrets', icon: KeyRoundIcon, view: SecretsPart, note: keys.data ? `${saved.value} saved` : '' },
  { id: 'appearance', name: 'Appearance', icon: PaletteIcon, view: LookPart, note: dark.value ? 'Dark' : 'Light' },
])
const open = computed(() => parts.value.find(p => p.id === props.section) ?? (phone.value || props.section ? undefined : parts.value[0]))
const missing = computed(() => !!props.section && !open.value)
const server = location.host
useTitle(() => `${open.value?.name ?? 'Settings'} - Corpo`)
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="phone && open ? open.name : 'Settings'" :back="phone && section ? '/settings' : undefined" back-name="Back to Settings" />
    <NotFound v-if="missing" class="flex-1" what="There is no such part of Settings." to="/settings" back="Open Settings" />
    <div v-else-if="!open" class="flex-1 overflow-y-auto" data-sections>
      <ul class="divide-y divide-border/60 border-b">
        <li v-for="p in parts" :key="p.id"><RouterLink :to="`/settings/${p.id}`" class="flex h-12 items-center gap-3 px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent"><component :is="p.icon" class="size-4 text-muted-foreground" /><span class="flex-1">{{ p.name }}</span><span :class="['text-xs', p.warn ? 'text-ask' : 'text-muted-foreground']">{{ p.note }}</span><ChevronRightIcon class="size-3.5 text-muted-foreground" /></RouterLink></li>
      </ul>
      <p class="data flex items-center gap-2 px-4 py-3 text-muted-foreground"><ServerIcon class="size-3.5" />{{ server }}</p>
    </div>
    <div v-else class="flex min-h-0 flex-1">
      <nav v-if="!phone" class="w-64 shrink-0 border-r bg-inset p-2 max-lg:w-48" aria-label="Settings" data-sections>
        <RouterLink v-for="p in parts" :key="p.id" :to="`/settings/${p.id}`" :aria-current="open.id === p.id ? 'page' : undefined" :class="['flex h-8 items-center gap-2.5 rounded-sm px-2 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', open.id === p.id ? 'bg-foreground/10 font-medium' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground']"><component :is="p.icon" class="size-3.5 shrink-0" /><span class="shrink-0">{{ p.name }}</span><span :class="['ml-auto truncate font-normal text-xs max-lg:hidden', p.warn ? 'text-ask' : 'text-muted-foreground']">{{ p.note }}</span></RouterLink>
      </nav>
      <div class="flex-1 overflow-y-auto" data-section><component :is="open.view" :key="open.id" /></div>
    </div>
  </main>
</template>
