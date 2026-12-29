<script setup lang="ts">
import { computed } from 'vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { LoaderIcon } from '../../elements/loader'
import Head from '../../parts/Head.vue'
import CopyText from '../../parts/run/CopyText.vue'
import SettingRow from '../../parts/SettingRow.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import { events, hm, log, now, nowExact, server, settings, ui } from '../../state'
import Page from './Page.vue'

const s = settings.server
const sec = (t: string) => t.split(':').reduce((n, x) => n * 60 + Number(x), 0)
const uptime = computed(() => hm(Math.max(0, sec(nowExact()) - sec(s.since))))
const load = [['Memory', 41, '3.3 of 8 GB'], ['Processor', 18, '0.7 of 4 cores'], ['Disk', 27, '22 of 80 GB']] as const
const backups = computed(() => [[s.backup, '412 MB', 'checked'], ['29 Dec, 03:00', '409 MB', 'checked'], ['28 Dec, 03:00', '398 MB', 'checked'], ['27 Dec, 03:00', '398 MB', 'checked']])
const last = computed(() => events.filter(e => e.by === 'server').slice(0, 5))
/** Thirty days. Two short stops: an update 11 days ago, and the restart today. */
const days = Array.from({ length: 30 }, (_, i) => i === 18 || i === 29)
function backUp() {
  s.backingUp = true
  setTimeout(() => {
    s.backingUp = false
    s.backup = `Today, ${now()}`
    log('server', 'done', 'Backup finished', { to: '/settings/server' })
  }, 1200)
}
function update() {
  s.updating = true
  setTimeout(() => {
    Object.assign(s, { updating: false, version: s.newer, newer: '', build: '7ae20b3', since: nowExact() })
    log('server', 'restart', `Server updated to ${s.version}`, { to: '/settings/server', more: 'All agents went on from their last saved step.' })
  }, 1500)
}
</script>

<template>
  <Page title="Server" :facts="[['Version', s.version], ['Uptime', uptime], ['Last 30 days', '99.99%']]">
    <div class="divide-y divide-border/60 border-b">
      <SettingRow name="Address"><template #value><CopyText :text="server" what="the address" /></template><StatusLabel :status="ui.online ? 'ok' : 'off'" :word="ui.online ? 'Healthy' : 'Not reached right now'" /></SettingRow>
      <SettingRow name="Version" :value="`${s.version} (${s.build})`" :note="s.newer ? `${s.newer} is ready. Agents pause for about a minute` : 'The newest'" data-version-row><Button v-if="s.newer" size="sm" :disabled="s.updating" @click="update"><span v-if="s.updating" class="inline-flex animate-spin"><LoaderIcon :size="14" /></span>{{ s.updating ? 'Updating' : `Update to ${s.newer}` }}</Button><StatusLabel v-else status="ok" word="Up to date" /></SettingRow>
      <SettingRow name="Running since" :value="`Today, ${s.since}`" note="Restarted for an update, down for 40 seconds" />
      <SettingRow name="Next backup" :value="s.nextBackup" note="Every night" />
      <SettingRow name="Certificate" value="valid until 14 Mar" note="Renews by itself" />
    </div>
    <section class="grid border-b sm:grid-cols-3 sm:divide-x max-sm:divide-y" data-name="Load"><div v-for="[name, n, of] in load" :key="name" class="px-4 pt-2.5 pb-3"><p class="flex items-baseline justify-between text-[13px]">{{ name }}<span class="data text-muted-foreground">{{ of }}</span></p><p class="mt-2 h-1.5 bg-foreground/15"><span class="block h-full bg-foreground/60" :style="{ width: `${n}%` }" /></p></div></section>
    <section class="border-b px-4 pt-3 pb-3" data-name="Health"><div class="flex h-6 gap-[3px]" role="img" aria-label="Last 30 days: two short stops"><span v-for="(stop, i) in days" :key="i" :class="['flex-1', stop ? 'bg-ask' : 'bg-ok/60']" /></div><div class="data mt-1.5 flex justify-between text-muted-foreground"><span>1 Dec</span><span>2 short stops, 95 s in all</span><span>today</span></div></section>
    <div class="grid xl:grid-cols-2 xl:divide-x">
      <section class="border-b" data-name="Backups"><Head title="Backups" as="h3" note="Kept 14 days"><Button size="sm" variant="outline" :disabled="s.backingUp" @click="backUp"><span v-if="s.backingUp" class="inline-flex animate-spin"><LoaderIcon :size="14" /></span>{{ s.backingUp ? 'Backing up' : 'Back up now' }}</Button></Head>
        <table class="rows data"><thead><tr><th>Made</th><th class="num">Size</th><th>State</th></tr></thead><tbody><tr v-for="[when, size, state] in backups" :key="when"><td class="w-full">{{ when }}</td><td class="num">{{ size }}</td><td><StatusLabel status="ok" :word="state" class="font-sans" /></td></tr></tbody></table>
      </section>
      <section class="border-b" data-name="Server log"><Head title="Server log" as="h3"><Button size="sm" variant="ghost" v-to="'/activity'">Activity</Button></Head><ul class="divide-y divide-border/60 border-t"><li v-for="e in last" :key="e.id" class="flex min-h-9 items-center gap-3 px-4 text-[13px]"><span class="data text-muted-foreground">{{ e.time }}</span><span class="truncate">{{ e.text }}</span></li></ul></section>
    </div>
  </Page>
</template>
