<script lang="ts">
/** Where the owner left Home. With "back" he comes to the same place, and the link that he used has the focus again. */
const left = { at: '', top: 0 }
</script>

<script setup lang="ts">
import type { DashboardAnswer } from './missing'
import Loading from '@web/parts/Loading.vue'
import PageBar from '@web/shell/PageBar.vue'
import { now } from '@web/state/clock'
import { connection, useAnswer } from '@web/state/live'
import { computed, nextTick, ref, watch } from 'vue'
import Overview from './a/Overview.vue'
import ControlRoom from './b/ControlRoom.vue'
import FirstSteps from './parts/FirstSteps.vue'
import { design, history } from './place'
import { clockOf, fullDay } from './words'

/** Home, in both designs. All numbers come from one answer, so they are all from the same moment. */
const answer = useAnswer<DashboardAnswer>('/api/dashboard')
const d = computed(() => answer.data)
const title = ref<HTMLElement | null>(null)
// The card that had the focus is gone. The next one takes it, or the title of the page after the last.
watch(() => d.value?.questions.length, async () => {
  await nextTick()
  if (document.activeElement === document.body) (document.querySelector<HTMLElement>('[data-needs-title]') ?? title.value)?.focus({ preventScroll: true })
}, { flush: 'post' })
const box = ref<HTMLElement | null>(null)
function leave(e: MouseEvent) {
  const el = e.target as HTMLElement
  const link = el.closest('a') ?? el.closest('tr')?.querySelector('a')
  Object.assign(left, { at: link?.getAttribute('href') ?? '', top: box.value?.scrollTop ?? 0 })
}
const isBack = history.state.forward != null
watch(box, async () => {
  if (!box.value || !isBack) return
  await nextTick()
  // The lanes and the chart draw themselves once they know their width.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!box.value) return
    box.value.scrollTop = left.top
    const link = [...box.value.querySelectorAll<HTMLElement>('a')].find(a => a.getAttribute('href') === left.at)
    ;(link ?? title.value)?.focus({ preventScroll: true })
  }))
}, { flush: 'post', once: true })
</script>

<template>
  <main class="flex flex-col" data-name="Home">
    <PageBar><h1 ref="title" tabindex="-1" class="font-semibold text-sm outline-none">Home</h1><span v-if="d" class="truncate pl-1.5 text-muted-foreground text-xs tabular-nums" :title="`All times are in ${d.day.timeZone}`"><span v-if="connection.notice" class="text-ask" data-old>Last known state: </span><span data-n="today">{{ fullDay(now) }}</span>, <span data-n="clock">{{ clockOf(now) }}</span></span></PageBar>
    <Loading v-if="!d" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else ref="box" class="flex-1 overflow-y-auto bg-inset" data-home @click.capture="leave">
      <div class="mx-auto max-w-[110rem] p-4 max-md:p-3">
        <FirstSteps v-if="!d.hasModel || !d.hasProject" :d="d" />
        <Overview v-else-if="design === 'a'" :d="d" @reload="answer.reload" />
        <ControlRoom v-else :d="d" @reload="answer.reload" />
      </div>
    </div>
  </main>
</template>
