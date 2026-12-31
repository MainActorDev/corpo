<script setup lang="ts">
import type { Field, Use } from '../skills'
import { ChevronDownIcon } from '@lucide/vue'
import Segments from '@web/parts/Segments.vue'
import Tick from '@web/parts/Tick.vue'
import Toggle from '@web/parts/Toggle.vue'
import { computed, ref } from 'vue'
import { valueOf } from '../skills'
import SettingValue from './SettingValue.vue'

/** One agent and one skill: on or off, when it is used, and the values of its settings. The same row on every page. */
const props = defineProps<{ name: string, sub?: string, to?: string, use: Use, form: Field[], label: string, tick?: boolean, unfolded?: boolean, problem?: string }>()
const emit = defineEmits<{ change: [change: Partial<Use>] }>()
const open = ref(props.unfolded ?? false)
const whens = [['fits', 'When it fits'], ['always', 'Always']] as const
const own = computed(() => props.form.filter(f => valueOf(props.use, f) !== f.value).length)
const flip = () => emit('change', { on: !props.use.on })
const set = (f: Field, v: string) => emit('change', { values: { ...props.use.values, [f.id]: v } })
</script>

<template>
  <li :data-use="name" :data-on="use.on || undefined">
    <button v-if="tick" type="button" role="checkbox" :aria-checked="use.on" :aria-label="name" class="flex min-h-10 w-full items-center gap-2.5 px-4 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11" @click="flip"><Tick :on="use.on" /><span class="shrink-0">{{ name }}</span><span class="truncate text-muted-foreground text-xs">{{ sub }}</span></button>
    <div v-else class="flex min-h-11 items-center gap-3 px-4 py-1.5 text-[13px]">
      <slot name="mark" />
      <span class="flex-1"><RouterLink v-if="to" :to="to" class="tap flex max-w-full items-center rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"><span class="truncate">{{ name }}</span></RouterLink><span v-if="sub" class="block truncate text-muted-foreground text-xs">{{ sub }}</span></span>
      <Toggle :model-value="use.on" :label="label" @update:model-value="flip" />
    </div>
    <div v-if="use.on" :class="['pb-2.5', tick ? 'pl-8 max-md:pl-2' : 'pl-10 max-md:pl-2']">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 pr-4">
        <Segments :label="`When ${name} is used`" :model-value="use.when" :options="whens" @update:model-value="v => emit('change', { when: v })" />
        <button v-if="form.length" type="button" :aria-expanded="open" class="tap ml-auto flex h-6 items-center gap-1.5 rounded-sm px-2 text-[13px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" data-settings @click="open = !open"><span>{{ form.length }} {{ form.length === 1 ? 'setting' : 'settings' }}<template v-if="own">, {{ own }} changed</template></span><ChevronDownIcon :class="['size-3.5', !open && '-rotate-90']" /></button>
      </div>
      <p v-if="problem" role="alert" class="px-2 pt-1 text-[13px] text-bad">{{ problem }}</p>
      <div v-if="open && form.length" class="mt-1.5 mr-4 ml-2 divide-y divide-border/60 rounded-md border bg-card" data-values>
        <div v-for="f in form" :key="f.id" class="flex min-h-10 items-center justify-between gap-3 px-3 py-1 text-[13px]"><span class="flex-1">{{ f.label }}</span><SettingValue class="w-36 shrink-0" :field="f" :model-value="valueOf(use, f)" :label="`${f.label}, for ${name}`" @update:model-value="v => set(f, v)" /></div>
      </div>
    </div>
  </li>
</template>
