<script setup lang="ts">
import { BellIcon, MailIcon, SmartphoneIcon } from '@lucide/vue'
import RoleMark from '../../parts/RoleMark.vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import Tick from '../../parts/Tick.vue'
import Head from '../../parts/Head.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Toggle from '../../parts/Toggle.vue'
import { notices, settings, threads } from '../../state'
import Page from './Page.vue'

const ways = [{ id: 'app', name: 'Here', icon: BellIcon }, { id: 'phone', name: 'Phone', icon: SmartphoneIcon }, { id: 'mail', name: 'Email', icon: MailIcon }]
const events = [['needs', 'An agent needs you', 'A pick, or a yes to a risky step'], ['limit', 'A task reaches its limit', 'Work stands still until you answer'], ['problem', 'Something breaks', 'Server, AI model or plugin'], ['done', 'A result is ready', 'A file waits in Files']] as const
</script>

<template>
  <Page title="Notifications" note="What reaches you, and where">
    <table class="rows border-b" data-name="What and where">
      <thead><tr class="border-t-0!"><th>Tell me when</th><th class="w-full max-md:hidden" /><th v-for="w in ways" :key="w.id" class="text-center"><span class="inline-flex items-center gap-1.5"><component :is="w.icon" class="size-3.5 max-sm:hidden" />{{ w.name }}</span></th></tr></thead>
      <tbody><tr v-for="[id, name, note] in events" :key="id" class="h-11"><td class="max-md:w-full">{{ name }}</td><td class="text-muted-foreground max-md:hidden">{{ note }}</td><td v-for="w in ways" :key="w.id" class="text-center max-md:px-0!"><button type="button" role="checkbox" :aria-checked="settings.tell[id]![w.id]" :aria-label="`${name}: ${w.name}`" class="inline-flex size-8 items-center justify-center rounded-sm align-middle outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-md:size-11" @click="settings.tell[id]![w.id] = !settings.tell[id]![w.id]"><Tick :on="settings.tell[id]![w.id]!" /></button></td></tr></tbody>
    </table>
    <div class="divide-y divide-border/60 border-b">
      <SettingRow name="Quiet at night" value="22:00 to 07:00" note="Your phone stays silent, unless something breaks"><Toggle v-model="settings.quiet" label="Quiet at night" /></SettingRow>
      <SettingRow name="Phone" value="Phone, Safari" note="Paired"><Button size="sm" variant="outline" v-to="'/settings/profile'">Devices</Button></SettingRow>
      <SettingRow name="Email" :value="settings.email" />
    </div>
    <Head title="Last ones sent" as="h3" :count="notices.length" />
    <ul class="divide-y divide-border/60 border-y" data-name="Last ones sent"><li v-for="n in notices" :key="n.id" class="flex min-h-9 items-center gap-3 px-4 text-[13px]"><RoleMark v-if="n.thread" :agent="threads[n.thread].agent" class="size-4.5" /><BellIcon v-else class="mx-0.5 size-3.5 text-muted-foreground" /><span class="flex-1 truncate">{{ n.text }}</span><span class="data text-muted-foreground">{{ n.time }}</span></li></ul>
  </Page>
</template>
