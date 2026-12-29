<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { ref } from 'vue'
import Head from '../../parts/Head.vue'
import RoleMark from '../../parts/RoleMark.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Toggle from '../../parts/Toggle.vue'
import { agents, company, depts, events, projects, server, settings, team } from '../../state'
import Page from './Page.vue'

const name = ref(company.value)
const hours = Array.from({ length: 24 }, (_, h) => h)
const on = (h: number) => settings.nightWork || (h >= Number(settings.workFrom.slice(0, 2)) && h < Number(settings.workTo.slice(0, 2)))
</script>

<template>
  <Page title="Company" :note="`${team.length} agents in ${depts.length} departments`" :facts="[['Projects', String(projects.length)], ['Started', '7 Dec'], ['This week', `${events.length} events`]]">
    <div class="divide-y divide-border/60 border-b">
      <SettingRow name="Name" note="Shown to you and in every mail"><form class="flex gap-2" @submit.prevent="company = name.trim()"><Input v-model="name" aria-label="Company name" class="w-52 max-md:w-40" /><Button type="submit" variant="outline" :disabled="!name.trim() || name.trim() === company">Save</Button></form></SettingRow>
      <SettingRow name="Address" :value="server" />
      <SettingRow name="Time zone" value="UTC+01:00" note="Used for limits, backups and quiet hours" />
      <SettingRow name="Agents"><template #value><span class="flex gap-1.5"><RoleMark v-for="a in team" :key="a" :agent="a" :title="agents[a]!.name" /></span></template><Button size="sm" variant="outline" v-to="'/company'">Open Company</Button></SettingRow>
      <SettingRow name="Work at night" :note="settings.nightWork ? 'Agents may work around the clock' : `Agents work from ${settings.workFrom} to ${settings.workTo}`"><Toggle v-model="settings.nightWork" label="Work at night" /></SettingRow>
    </div>
    <Head title="Working hours" as="h3" />
    <div class="px-4 pb-4" role="img" :aria-label="settings.nightWork ? 'All hours' : `${settings.workFrom} to ${settings.workTo}`" data-name="Working hours"><div class="flex h-7 gap-px"><span v-for="h in hours" :key="h" :class="['flex-1', on(h) ? 'bg-foreground/50' : 'bg-foreground/10']" /></div><div class="data mt-1 flex justify-between text-muted-foreground"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div></div>
  </Page>
</template>
