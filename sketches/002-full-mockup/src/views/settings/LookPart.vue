<script setup lang="ts">
import { CheckIcon } from '@lucide/vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import Segments from '../../parts/Segments.vue'
import SettingRow from '../../parts/SettingRow.vue'
import { setDark, settings, ui } from '../../state'

const themes = [{ id: 'light', name: 'Light', dark: false }, { id: 'dark', name: 'Dark', dark: true }]
</script>

<template>
  <div>
    <h2 class="font-semibold text-3xl tracking-tight">Appearance</h2>
    <div class="mt-7 grid grid-cols-2 gap-5 max-sm:gap-3" role="radiogroup" aria-label="Theme" data-name="Theme">
      <button v-for="t in themes" :key="t.id" type="button" role="radio" :aria-checked="ui.dark === t.dark" :data-theme="t.id" class="group/theme text-left outline-none" @click="setDark(t.dark)">
        <!-- A small picture of the real screen, in that theme -->
        <span :class="['block overflow-hidden rounded-xl transition-shadow group-focus-visible/theme:ring-[3px] group-focus-visible/theme:ring-ring', ui.dark === t.dark ? 'ring-[3px] ring-foreground' : 'ring-1 ring-border group-hover/theme:shadow-lg']">
          <span :class="['flex h-52 max-sm:h-36', t.dark ? 'bg-[#020817] text-[#f8fafc]' : 'bg-white text-[#020817]']" aria-hidden="true">
            <span :class="['flex w-9 flex-col items-center gap-2.5 py-3 max-sm:w-6', t.dark ? 'bg-[#0f1a2e]' : 'bg-[#f1f5f9]']"><span class="size-4 rounded bg-current" /><span v-for="n in 4" :key="n" class="size-2.5 rounded-full bg-current opacity-25" /></span>
            <span class="flex flex-1 flex-col p-4 max-sm:p-2.5"><span class="font-semibold text-sm max-sm:text-xs">2 questions for you</span>
              <span class="mt-3 grid flex-1 grid-cols-2 gap-2"><span :class="['rounded-md', t.dark ? 'bg-[#1e293b]' : 'bg-[#e2e8f0]']" /><span :class="['rounded-md', t.dark ? 'bg-[#334155]' : 'bg-[#cbd5e1]']" /></span>
              <span class="mt-3 flex items-center gap-2"><AgentPortrait agent="designer" class="size-6" /><AgentPortrait agent="writer" class="size-6" /><span :class="['ml-auto h-5 w-14 rounded max-sm:w-8', t.dark ? 'bg-[#3b82f6]' : 'bg-[#2563eb]']" /></span>
            </span>
          </span>
        </span>
        <span class="mt-3 flex items-center gap-2 font-medium"><span :class="['flex size-5 items-center justify-center rounded-full', ui.dark === t.dark ? 'bg-foreground text-background' : 'ring-1 ring-foreground/30']"><CheckIcon v-if="ui.dark === t.dark" class="size-3" :stroke-width="3.5" /></span>{{ t.name }}</span>
      </button>
    </div>
    <SettingRow name="Text size in chats" class="mt-6"><Segments v-model="settings.textSize" label="Text size" :options="[['normal', 'Normal'], ['large', 'Large']]" /></SettingRow>
    <div class="flex gap-4 rounded-2xl bg-muted p-5" data-name="Example"><AgentPortrait agent="pm" class="size-10" /><p class="flex-1"><span class="block font-semibold text-sm">Product Manager</span><span :class="['mt-1 block leading-relaxed', settings.textSize === 'large' ? 'text-lg' : 'text-[0.9375rem]']">The main message will be control: see what agents do, and stop them when you need to.</span></p></div>
  </div>
</template>
