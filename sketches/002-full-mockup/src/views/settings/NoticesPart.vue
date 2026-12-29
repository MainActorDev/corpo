<script setup lang="ts">
import { BellIcon, CheckIcon, MailIcon, SmartphoneIcon } from '@lucide/vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Toggle from '../../parts/Toggle.vue'
import { settings } from '../../state'

const ways = [{ id: 'app', name: 'Here', icon: BellIcon }, { id: 'phone', name: 'Phone', icon: SmartphoneIcon }, { id: 'mail', name: 'Email', icon: MailIcon }]
const events = [['needs', 'An agent needs you'], ['limit', 'A task reaches its limit'], ['problem', 'Something breaks'], ['done', 'A result is ready']] as const
</script>

<template>
  <div>
    <h2 class="font-semibold text-3xl tracking-tight">Notifications</h2>
    <div class="mt-7 overflow-hidden rounded-2xl bg-muted px-6 pt-7 max-sm:px-4" aria-hidden="true" data-name="Example">
      <div class="mx-auto flex max-w-md items-center gap-3.5 rounded-t-2xl bg-background px-5 pt-4 pb-6 shadow-lg"><AgentPortrait agent="designer" class="size-11" /><p class="flex-1 text-sm"><span class="block font-semibold">The Designer needs you</span><span class="block text-muted-foreground">Two directions are ready. Pick one.</span></p><span class="self-start text-muted-foreground text-xs">now</span></div>
    </div>
    <table class="mt-6 w-full" data-name="What and where">
      <thead><tr class="border-b text-muted-foreground text-xs"><th class="py-3 text-left font-medium">Tell me when</th><th v-for="w in ways" :key="w.id" class="w-20 py-3 font-medium max-sm:w-14"><span class="flex flex-col items-center gap-1"><component :is="w.icon" class="size-4" />{{ w.name }}</span></th></tr></thead>
      <tbody><tr v-for="[id, name] in events" :key="id" class="border-b"><th class="py-3 text-left font-medium">{{ name }}</th><td v-for="w in ways" :key="w.id" class="text-center"><button type="button" role="checkbox" :aria-checked="settings.tell[id]![w.id]" :aria-label="`${name}: ${w.name}`" class="inline-flex size-11 items-center justify-center rounded-lg outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="settings.tell[id]![w.id] = !settings.tell[id]![w.id]"><span :class="['flex size-6 items-center justify-center rounded-md border', settings.tell[id]![w.id] ? 'border-foreground bg-foreground text-background' : 'border-foreground/30']"><CheckIcon v-if="settings.tell[id]![w.id]" class="size-4" :stroke-width="3" /></span></button></td></tr></tbody>
    </table>
    <SettingRow name="Quiet at night" note="From 22:00 to 07:00 your phone stays silent, unless something breaks"><Toggle v-model="settings.quiet" label="Quiet at night" /></SettingRow>
  </div>
</template>
