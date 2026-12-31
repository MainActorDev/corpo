<script setup lang="ts">
import type { AgentUse, SkillSetting } from '../../../../server/src/api-types.ts'
import type { Problem } from '../../state/api'
import { ChevronDownIcon } from '@lucide/vue'
import { computed, ref } from 'vue'
import { isRefused } from '../../state/saved'
import { valueOf } from '../../state/skills'
import Failed from '../Failed.vue'
import Segments from '../Segments.vue'
import Tick from '../Tick.vue'
import Toggle from '../Toggle.vue'
import SettingValue from './SettingValue.vue'

/** One agent and one skill: on or off, when it is used, and the values of its settings. The same row on every page. */
const props = defineProps<{ name: string, sub?: string, to?: string, use: AgentUse, settings: SkillSetting[], label: string, tick?: boolean, problem?: Problem | null, busy?: boolean }>()
const emit = defineEmits<{ change: [change: Partial<AgentUse>], again: [] }>()
const open = ref(false)
const whens = [['fits', 'When it fits'], ['always', 'Always']] as const
const own = computed(() => props.settings.filter(s => valueOf(props.use, s) !== s.value).length)
const flip = () => emit('change', { on: !props.use.on })
const set = (s: SkillSetting, v: string) => emit('change', { values: { ...props.use.values, [s.id]: v } })
</script>

<template>
  <li :data-use="name" :data-on="use.on || undefined">
    <button v-if="tick" type="button" role="checkbox" :aria-checked="use.on" :aria-label="name" class="flex min-h-10 w-full items-center gap-2.5 px-4 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11" @click="flip"><Tick :on="use.on" /><span class="max-w-[60%] shrink-0 truncate">{{ name }}</span><span class="truncate text-muted-foreground text-xs">{{ sub }}</span></button>
    <div v-else class="flex min-h-11 items-center gap-3 px-4 py-1.5 text-[13px]">
      <slot name="mark" />
      <span class="flex-1"><RouterLink v-if="to" :to="to" class="tap flex max-w-full items-center rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"><span class="truncate">{{ name }}</span></RouterLink><span v-if="sub" class="block truncate text-muted-foreground text-xs">{{ sub }}</span></span>
      <Toggle :model-value="use.on" :label="label" @update:model-value="flip" />
    </div>
    <!-- Not inside the part below: a switch that was refused is off again. -->
    <template v-if="problem"><p v-if="isRefused(problem)" role="alert" class="px-4 pb-2 text-[13px] text-bad [overflow-wrap:anywhere]">{{ problem.message }}</p><Failed v-else :problem="problem" :busy="busy" what="Not saved." class="px-4 pb-2" @again="emit('again')" /></template>
    <div v-if="use.on" :class="['pb-2.5', tick ? 'pl-8 max-md:pl-2' : 'pl-10 max-md:pl-2']">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 pr-4">
        <Segments :label="`When ${name} is used`" :model-value="use.use" :options="whens" @update:model-value="v => emit('change', { use: v })" />
        <button v-if="settings.length" type="button" :aria-expanded="open" class="tap ml-auto flex h-6 items-center gap-1.5 rounded-sm px-2 text-[13px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" data-settings @click="open = !open"><span>{{ settings.length }} {{ settings.length === 1 ? 'setting' : 'settings' }}<template v-if="own">, {{ own }} changed</template></span><ChevronDownIcon :class="['size-3.5', !open && '-rotate-90']" /></button>
      </div>
      <div v-if="open && settings.length" class="mt-1.5 mr-4 ml-2 divide-y divide-border/60 rounded-md border bg-card" data-values>
        <div v-for="s in settings" :key="s.id" class="flex min-h-10 items-center justify-between gap-3 px-3 py-1 text-[13px]"><span class="flex-1 [overflow-wrap:anywhere]">{{ s.label }}</span><SettingValue class="w-36 shrink-0" :setting="s" :model-value="valueOf(use, s)" :label="`${s.label}, for ${name}`" @update:model-value="v => set(s, v)" /></div>
      </div>
    </div>
  </li>
</template>
