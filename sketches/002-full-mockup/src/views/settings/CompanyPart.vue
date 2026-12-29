<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { ref } from 'vue'
import LogoMark from '../../docs/LogoMark.vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Toggle from '../../parts/Toggle.vue'
import { company, server, settings, team } from '../../state'

const name = ref(company.value)
const hours = Array.from({ length: 24 }, (_, h) => h)
const on = (h: number) => settings.nightWork || (h >= Number(settings.workFrom.slice(0, 2)) && h < Number(settings.workTo.slice(0, 2)))
</script>

<template>
  <div>
    <h2 class="font-semibold text-3xl tracking-tight">Company</h2>
    <section class="mt-7 flex items-center gap-6 rounded-2xl bg-foreground p-7 text-background max-sm:p-5" data-name="Name plate">
      <LogoMark class="size-16 shrink-0" />
      <div class="flex-1"><p class="truncate font-semibold text-3xl tracking-tight">{{ name || 'Your company' }}</p><p class="mt-1 text-sm opacity-70">{{ server }}</p></div>
      <div class="-space-x-2.5 flex max-sm:hidden"><AgentPortrait v-for="a in team" :key="a" :agent="a" class="size-10 ring-3 ring-foreground" /></div>
    </section>
    <SettingRow name="Name" note="Shown to you and in every mail" class="mt-3"><form class="flex gap-2 max-sm:w-full" @submit.prevent="company = name.trim()"><Input v-model="name" aria-label="Company name" class="w-60 max-sm:flex-1 max-md:h-11" /><Button type="submit" variant="outline" :disabled="!name.trim() || name.trim() === company">Save</Button></form></SettingRow>
    <SettingRow name="Agents and departments" :note="`${team.length} agents in five departments`"><Button size="sm" variant="outline" v-to="'/company'">Open Company</Button></SettingRow>
    <SettingRow name="Work at night" :note="settings.nightWork ? 'Agents may work around the clock' : `Agents work from ${settings.workFrom} to ${settings.workTo}`" stack>
      <div class="flex items-center gap-6">
        <div class="flex-1" role="img" :aria-label="settings.nightWork ? 'All hours' : `${settings.workFrom} to ${settings.workTo}`"><div class="flex h-10 gap-0.5"><span v-for="h in hours" :key="h" :class="['flex-1 rounded-xs transition-colors', on(h) ? 'bg-foreground/70' : 'bg-muted']" /></div><div class="mt-1.5 flex justify-between text-muted-foreground text-xs tabular-nums"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></div>
        <Toggle v-model="settings.nightWork" label="Work at night" />
      </div>
    </SettingRow>
  </div>
</template>
