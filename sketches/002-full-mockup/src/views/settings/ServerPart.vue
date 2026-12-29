<script setup lang="ts">
import { CheckCircleIcon, DatabaseBackupIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { LoaderIcon } from '../../elements/loader'
import SettingRow from '../../parts/SettingRow.vue'
import { log, now, server, settings, ui } from '../../state'

const s = settings.server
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
    Object.assign(s, { updating: false, version: s.newer, newer: '' })
    log('server', 'restart', `Server updated to ${s.version}`, { to: '/settings/server', more: 'All agents went on from their last saved step.' })
  }, 1500)
}
</script>

<template>
  <div>
    <h2 class="font-semibold text-3xl tracking-tight">Server</h2>
    <section class="mt-7 rounded-2xl bg-muted p-6 max-sm:p-5" data-name="Health">
      <div class="flex flex-wrap items-center justify-between gap-3"><p class="flex items-center gap-2.5 font-semibold text-xl tracking-tight"><CheckCircleIcon class="size-5 text-green-600 dark:text-green-400" />{{ ui.online ? 'Healthy' : 'Not reached right now' }}</p><p class="text-muted-foreground text-sm">{{ server }}</p></div>
      <div class="mt-5 flex h-12 items-end gap-1" role="img" aria-label="Last 30 days: two short stops"><span v-for="(stop, i) in days" :key="i" :class="['flex-1 rounded-sm', stop ? 'h-2/3 bg-orange-400' : 'h-full bg-green-600/70 dark:bg-green-400/70']" /></div>
      <div class="mt-2 flex justify-between text-muted-foreground text-xs"><span>30 days ago</span><span>Two short stops, 95 seconds in all</span><span>Today</span></div>
      <dl class="mt-6 grid grid-cols-3 gap-5 text-sm">
        <div v-for="[name, n, of] in [['Memory', 41, '3.3 of 8 GB'], ['Processor', 18, '2 of 4 cores busy'], ['Disk', 27, '22 of 80 GB']] as const" :key="name"><dt class="font-medium">{{ name }}</dt><dd class="mt-2"><span class="block h-1.5 overflow-hidden rounded-full bg-foreground/10"><span class="block h-full rounded-full bg-foreground" :style="{ width: `${n}%` }" /></span><span class="mt-1.5 block text-muted-foreground text-xs">{{ of }}</span></dd></div>
      </dl>
    </section>
    <SettingRow name="Version" :note="s.newer ? `You run ${s.version}. ${s.newer} is ready, agents pause for about a minute` : `You run ${s.version}, the newest`" class="mt-3" data-version-row><Button v-if="s.newer" :disabled="s.updating" @click="update"><span v-if="s.updating" class="inline-flex animate-spin"><LoaderIcon /></span>{{ s.updating ? 'Updating' : `Update to ${s.newer}` }}</Button><span v-else class="flex items-center gap-1.5 text-sm"><CheckCircleIcon class="size-4 text-green-600 dark:text-green-400" />Up to date</span></SettingRow>
    <section class="mt-6" data-name="Backups">
      <h3 class="font-semibold text-xl tracking-tight">Backups</h3>
      <div class="mt-4 flex items-center gap-5 max-sm:flex-wrap">
        <DatabaseBackupIcon class="size-9 shrink-0 text-muted-foreground" :stroke-width="1.25" />
        <dl class="flex flex-1 gap-10 max-sm:gap-6"><div><dt class="text-muted-foreground text-sm">Last</dt><dd class="mt-0.5 font-medium tabular-nums">{{ s.backup }}</dd></div><div><dt class="text-muted-foreground text-sm">Next</dt><dd class="mt-0.5 font-medium tabular-nums">{{ s.nextBackup }}</dd></div></dl>
        <Button variant="outline" :disabled="s.backingUp" @click="backUp"><span v-if="s.backingUp" class="inline-flex animate-spin"><LoaderIcon /></span>{{ s.backingUp ? 'Backing up' : 'Back up now' }}</Button>
      </div>
      <p class="mt-4 text-muted-foreground text-sm">Kept for 14 days, away from this server. Secrets are encrypted.</p>
    </section>
  </div>
</template>
