<script setup lang="ts">
import type { CataloguePlugin, DownloadImageAnswer, PluginInfo } from '../../../../server/src/api-types.ts'
import type { useDocker } from '../../state/containers'
import { ContainerIcon, ExternalLinkIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref, watch } from 'vue'
import { Problem } from '../../state/api'
import { announce } from '../../state/announce'
import { changed } from '../../state/live'
import { useSending } from '../../state/sending'
import { listed } from '../../state/skills'
import Failed from '../../parts/Failed.vue'
import StatusLabel from '../../parts/StatusLabel.vue'

/** What is missing before the tools of a plugin can run, and the way to get it. It is gone when everything is there. Nothing is downloaded without the button. */
const props = defineProps<{ plugin: PluginInfo | CataloguePlugin, docker: ReturnType<typeof useDocker>, installed: boolean }>()
const { answer, state, why } = props.docker
const titles = { asking: '', ready: '', unclear: 'Its tools cannot run yet', missing: 'Its tools need Docker', stopped: 'Its tools need Docker to run', image: 'Its tools need one download' } as const
/** What the plugin does without Docker. */
const rest = computed(() => {
  const { skills, page } = props.plugin
  const works = [...skills.length ? [skills.length === 1 ? 'its skill' : 'its skills'] : [], ...page ? ['its page'] : []]
  const says = works.length ? `${listed(works).replace(/^i/, 'I')} ${works.length > 1 || skills.length > 1 ? 'work' : 'works'} without it.` : 'The plugin brings nothing else, so it does nothing until then.'
  return props.installed ? says : `${says} You can ${'installed' in props.plugin && props.plugin.installed ? 'update' : 'install'} it already.`
})
const download = computed(() => answer.data?.download ?? null)
const isLoading = computed(() => download.value?.state === 'running')
const size = computed(() => `${Math.max(1, Math.round((answer.data?.image.bytes ?? 0) / 1e6))} MB`)
const parts = computed(() => !download.value?.total ? 'Docker prepares the download' : `${download.value.done} of ${download.value.total} parts are here`)

const box = ref<HTMLElement | null>(null)
const { busy, problem, send } = useSending('download-image', true)
const failed = computed(() => problem.value ?? (download.value?.state === 'failed' && download.value.problem ? new Problem('internal', download.value.problem) : null))
async function start() {
  const done = await send<DownloadImageAnswer>('/api/containers/image')
  if (!done)
    return void answer.reload()
  changed(['/api/containers'], done.asOf)
  // The button goes away, and the progress stands in its place.
  box.value?.querySelector('h3')?.focus()
}
watch(() => download.value?.state, (now, before) => {
  if (before === 'running' && now === 'failed')
    announce('The download did not finish.')
})
watch(state, async (now, before) => {
  if (now !== 'ready' || before === 'asking')
    return
  const hadFocus = box.value?.contains(document.activeElement)
  announce(`The tools of ${props.plugin.name} can run now.`)
  await nextTick()
  if (hadFocus)
    document.querySelector<HTMLElement>('[data-try], [data-install]')?.focus()
})
</script>

<template>
  <p v-if="state === 'asking'" class="border-b px-4 py-2.5 text-[13px] text-muted-foreground" role="status" data-docker="asking">Corpo looks whether Docker is ready for its tools.</p>
  <section v-else-if="state !== 'ready'" ref="box" class="flex items-start gap-3 border-b bg-ask/[0.06] px-4 py-3 text-[13px] leading-5" :data-docker="state">
    <ContainerIcon class="mt-0.5 size-4 shrink-0 text-ask" aria-hidden="true" />
    <div class="max-w-3xl flex-1 [overflow-wrap:anywhere]">
      <h3 tabindex="-1" class="font-semibold text-sm outline-none">{{ titles[state] }}</h3>
      <p>{{ why }} <template v-if="state === 'missing'">Install it on the computer that Corpo runs on, and start it. </template><template v-if="state === 'missing' || state === 'stopped'">This page notices it by itself.</template></p>
      <p class="text-muted-foreground" data-still-works>{{ rest }}</p>
      <Button v-if="state === 'missing'" size="sm" variant="outline" class="mt-2" as-child><a href="https://www.docker.com/products/docker-desktop/" target="_blank" rel="noopener noreferrer" data-get-docker>Get Docker Desktop<ExternalLinkIcon class="size-3.5" /><span class="sr-only">, opens in a new tab</span></a></Button>
      <template v-if="state === 'image'">
        <div v-if="isLoading" class="mt-2 max-w-md" data-download="running">
          <div class="flex flex-wrap items-center gap-x-3"><StatusLabel status="working" word="Downloading" /><span class="text-muted-foreground" data-parts>{{ parts }}</span></div>
          <div role="progressbar" aria-label="Download of the image for tools" aria-valuemin="0" :aria-valuemax="download!.total || undefined" :aria-valuenow="download!.total ? download!.done : undefined" :aria-valuetext="parts" class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-foreground/15"><div :class="['h-full rounded-full bg-foreground/70', !download!.total && 'w-full opacity-30 motion-safe:animate-pulse']" :style="download!.total ? { width: `${download!.done / download!.total * 100}%` } : undefined" /></div>
          <p class="mt-1.5 text-muted-foreground">It goes on when you leave this page.</p>
        </div>
        <template v-else>
          <p class="text-muted-foreground">It is {{ answer.data!.image.name }} from Docker Hub, and {{ size }} large. All plugins with tools share it.</p>
          <Failed v-if="failed" :problem="failed" :busy="busy" what="Not downloaded." class="mt-2" data-download="failed" @again="start" />
          <Button v-else size="sm" class="mt-2" :disabled="busy" data-download-image @click="start">Download {{ size }}</Button>
        </template>
      </template>
    </div>
  </section>
</template>
