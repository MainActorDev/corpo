<script setup lang="ts">
import { computed } from 'vue'
import SettingRow from '../../parts/SettingRow.vue'
import Stepper from '../../parts/Stepper.vue'
import Toggle from '../../parts/Toggle.vue'
import { colourOf } from '../../parts/looks'
import { agents, settings, team, today, usage } from '../../state'

const used = computed(() => usage.value.days[today]!)
const total = computed(() => Object.values(used.value).reduce((a, b) => a + b, 0))
const asks = [
  ['send', 'Send something outside', 'Mail, posts, messages'],
  ['online', 'Put a page online', ''],
  ['delete', 'Delete a file', ''],
  ['spend', 'Spend money', ''],
] as const
</script>

<template>
  <div>
    <h2 class="font-semibold text-3xl tracking-tight">Limits</h2>
    <section class="mt-7 rounded-2xl bg-muted p-6 max-sm:p-5" data-name="Today">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4"><p><span class="font-semibold text-4xl tabular-nums tracking-tight">{{ total }} min</span><span class="ml-2.5 text-muted-foreground">used today</span></p><p class="text-muted-foreground tabular-nums">{{ settings.perDay }} min limit</p></div>
      <div class="mt-4 flex h-5 gap-px overflow-hidden rounded-md bg-foreground/10" role="img" :aria-label="team.map(a => `${agents[a]!.name} ${used[a]} min`).join(', ')"><span v-for="a in team.filter(x => used[x])" :key="a" class="h-full" :style="{ width: `${used[a]! / settings.perDay * 100}%`, background: colourOf(a) }" /></div>
      <ul class="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm"><li v-for="a in team.filter(x => used[x])" :key="a" class="flex items-center gap-2"><span class="size-2.5 rounded-full" :style="{ background: colourOf(a) }" />{{ agents[a]!.name }}<span class="text-muted-foreground tabular-nums">{{ used[a] }} min</span></li></ul>
    </section>
    <section class="mt-3" data-name="Time">
      <SettingRow name="All agents, one day"><Stepper v-model="settings.perDay" label="All agents, one day" :step="30" :min="30" :max="1440" /></SettingRow>
      <SettingRow name="One task" note="Each agent can have its own limit"><Stepper v-model="settings.perTask" label="One task" /></SettingRow>
      <SettingRow name="Agents working at once"><Stepper v-model="settings.atOnce" label="Agents working at once" :step="1" :min="1" :max="10" unit="" /></SettingRow>
      <SettingRow name="Pause when the AI plan reaches" note="You get a message before that"><Stepper v-model="settings.planStop" label="AI plan" :step="5" :min="10" :max="100" unit="%" /></SettingRow>
    </section>
    <section class="mt-8" data-name="Ask me first">
      <h3 class="font-semibold text-xl tracking-tight">Ask me before an agent may</h3>
      <SettingRow v-for="[id, name, note] in asks" :key="id" :name="name" :note="note"><Toggle v-model="settings.asks[id]!" :label="name" /></SettingRow>
    </section>
  </div>
</template>
