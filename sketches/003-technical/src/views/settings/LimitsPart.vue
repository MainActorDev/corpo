<script setup lang="ts">
import { computed } from 'vue'
import SettingRow from '../../parts/SettingRow.vue'
import Stepper from '../../parts/Stepper.vue'
import Toggle from '../../parts/Toggle.vue'
import { shadeOf } from '../../parts/looks'
import { agents, settings, stats, team, today, usage } from '../../state'
import RoleMark from '../../parts/RoleMark.vue'
import Head from '../../parts/Head.vue'
import Page from './Page.vue'

const used = computed(() => usage.value.days[today]!)
const total = computed(() => Object.values(used.value).reduce((a, b) => a + b, 0))
const min = (n: number) => Math.round(n)
const asks = [
  ['send', 'Send something outside', 'Mail, posts, messages'],
  ['online', 'Put a page online', 'Preview and live'],
  ['delete', 'Delete a file', 'In any project'],
  ['spend', 'Spend money', 'Above the AI plan'],
] as const
</script>

<template>
  <Page title="Limits" note="Work stops at a limit and asks you." :facts="[['Used today', `${min(total)} min`], ['Limit', `${settings.perDay} min`], ['AI plan', `${stats.plan}%`]]">
    <section class="border-b px-4 pt-3 pb-3" data-name="Today">
      <div class="flex h-4 gap-px bg-foreground/10" role="img" :aria-label="team.map(a => `${agents[a]!.name} ${min(used[a]!)} min`).join(', ')"><span v-for="a in team.filter(x => used[x])" :key="a" class="h-full" :style="{ width: `${used[a]! / settings.perDay * 100}%`, background: shadeOf(a) }" /></div>
      <ul class="mt-2 flex flex-wrap gap-x-5 text-[13px]"><li v-for="a in team.filter(x => used[x])" :key="a" class="flex min-h-6 items-center gap-2"><span class="size-2.5" :style="{ background: shadeOf(a) }" />{{ agents[a]!.name }}<span class="data text-muted-foreground">{{ min(used[a]!) }} min</span></li></ul>
    </section>
    <section data-name="Time"><Head title="Time and plan" as="h3" />
      <div class="divide-y divide-border/60 border-y">
        <SettingRow name="All agents, one day" note="Then nothing new starts until midnight"><Stepper v-model="settings.perDay" label="All agents, one day" :step="30" :min="30" :max="1440" /></SettingRow>
        <SettingRow name="One task" note="Each agent can have its own limit"><Stepper v-model="settings.perTask" label="One task" /></SettingRow>
        <SettingRow name="Agents at once" note="The others wait their turn"><Stepper v-model="settings.atOnce" label="Agents working at once" :step="1" :min="1" :max="10" unit="" /></SettingRow>
        <SettingRow name="Pause at AI plan" note="You get a message before that"><Stepper v-model="settings.planStop" label="AI plan" :step="5" :min="10" :max="100" unit="%" /></SettingRow>
      </div>
    </section>
    <section data-name="Limits by agent"><Head title="By agent" as="h3" note="Change them on the agent's profile" />
      <table class="rows border-b"><thead><tr><th>Agent</th><th class="num">One task</th><th class="num">One day</th><th class="num max-sm:hidden">Used today</th></tr></thead><tbody><tr v-for="a in team" :key="a"><td class="w-full"><span class="flex items-center gap-2.5"><RoleMark :agent="a" class="size-4.5" /><RouterLink :to="`/company/${a}`" class="open tap flex items-center">{{ agents[a]!.name }}</RouterLink></span></td><td class="num data">{{ agents[a]!.perTask }} min</td><td class="num data">{{ agents[a]!.perDay }} min</td><td class="num data text-muted-foreground max-sm:hidden">{{ min(used[a] ?? 0) }} min</td></tr></tbody></table>
    </section>
    <section data-name="Ask me first"><Head title="Ask me before an agent may" as="h3" />
      <div class="divide-y divide-border/60 border-y"><SettingRow v-for="[id, name, note] in asks" :key="id" :name="name" :note="note"><Toggle v-model="settings.asks[id]!" :label="name" /></SettingRow></div>
    </section>
  </Page>
</template>
