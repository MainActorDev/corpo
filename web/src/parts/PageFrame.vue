<script setup lang="ts">
import type { PageLinkAnswer, PictureInfo } from '../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useElementSize } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { get, problemOf } from '../state/api'
import { connection } from '../state/live'
import Loading from './Loading.vue'

/**
 * A page of the Designer, from the second address, at the width that it stands for and made smaller to fit. Nobody checked
 * what is in it, so it gets no rights at all, and nothing of it ever becomes a part of this document.
 */
const props = defineProps<{ versionId: string, view: 'laptop' | 'phone', title: string, pictures?: PictureInfo[] }>()
const PATIENCE_MS = 20_000
const OFF = 'The second address of Corpo does not answer, so the page cannot be shown.'
const box = ref<HTMLElement | null>(null)
const frame = ref<HTMLIFrameElement | null>(null)
const { width: room, height } = useElementSize(box)
const width = computed(() => props.view === 'laptop' ? 1440 : 390)
const scale = computed(() => Math.min(1, room.value / width.value))
const picture = computed(() => props.pictures?.find(p => p.view === props.view))

const state = ref<'loading' | 'shown' | 'failed'>('loading')
const problem = ref('')
/** A new link makes a new frame, because a frame that failed cannot be asked again. */
const link = ref<{ url: string, nr: number } | null>(null)
let nr = 0
let renewed = false
let timer: ReturnType<typeof setTimeout> | undefined

/** Every load gets a link of its own, because a link works for ten minutes only. */
async function load(again = false) {
  const mine = ++nr
  renewed = again
  clearTimeout(timer)
  link.value = null
  state.value = 'loading'
  try {
    const { url } = await get<PageLinkAnswer>(`/api/pages/${encodeURIComponent(props.versionId)}`)
    if (mine !== nr)
      return
    link.value = { url, nr: mine }
    timer = setTimeout(() => mine === nr && fail(OFF), PATIENCE_MS)
  }
  catch (e) {
    if (mine === nr)
      fail(problemOf(e).message)
  }
}
function fail(why: string) {
  nr++
  clearTimeout(timer)
  link.value = null
  problem.value = why
  state.value = 'failed'
}
/**
 * A browser says "loaded" for a refusal and for a server that is away too. The second address puts an empty frame at the
 * end of every page that it really sends, and the number of frames inside is the one thing that can be seen from here.
 */
async function onLoad() {
  const mine = nr
  for (let i = 0; i < 10; i++) {
    if (mine !== nr)
      return
    if ((frame.value?.contentWindow?.length ?? 0) > 0) {
      clearTimeout(timer)
      renewed = false
      state.value = 'shown'
      return
    }
    await new Promise(done => setTimeout(done, 50))
  }
  if (mine !== nr)
    return
  // The link was too old, or from before a restart of the server. A new one is tried once.
  if (renewed)
    fail(OFF)
  else void load(true)
}
watch(() => props.versionId, () => void load(), { immediate: true })
watch(() => connection.open, open => open && state.value === 'failed' && void load())
onBeforeUnmount(() => { nr++; clearTimeout(timer) })
</script>

<template>
  <div ref="box" class="group/page relative h-full overflow-hidden bg-inset" :data-page="state" :data-view="view">
    <div v-if="link" class="mx-auto h-full overflow-hidden" :style="{ width: `${width * scale}px` }">
      <iframe
        :key="link.nr" ref="frame" :src="link.url" :title="title" sandbox="" referrerpolicy="no-referrer" :class="['max-w-none origin-top-left border-0 bg-white', state !== 'shown' && 'invisible']"
        :style="{ width: `${width}px`, height: `${height / (scale || 1)}px`, transform: `scale(${scale})` }" @load="onLoad"
      />
    </div>
    <Loading v-if="state === 'loading'" class="absolute inset-x-0 top-0" />
    <div v-if="state === 'failed'" class="h-full overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" tabindex="0" role="region" :aria-label="title">
      <div role="alert" class="flex flex-wrap items-center gap-3 border-b bg-background px-4 py-2.5 text-[13px]" data-page-off><p class="min-w-40 flex-1">{{ problem }}<template v-if="picture"> Below is the picture that the page camera took of it.</template></p><Button size="sm" variant="outline" @click="load()">Try again</Button></div>
      <img v-if="picture" :src="`/api/pictures/${picture.id}`" :width="picture.width" :height="picture.height" :alt="`Picture of ${title}`" class="mx-auto h-auto max-w-full" :style="{ width: `${width * scale}px` }">
    </div>
    <!-- The frame is another document, so its focus is drawn here. -->
    <span class="pointer-events-none absolute inset-0 hidden ring-2 ring-ring ring-inset group-has-[iframe:focus]/page:block" />
  </div>
</template>
