<script lang="ts">
/** Where the owner left Home. With "back" he comes to the same place, and the link that he used has the focus again. */
const left = { known: false, top: 0, card: '', at: '' }
</script>

<script setup lang="ts">
import type { HomeAnswer } from '../../../server/src/api-types.ts'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import KeyCard from '../parts/KeyCard.vue'
import Loading from '../parts/Loading.vue'
import PageBar from '../shell/PageBar.vue'
import { now } from '../state/clock'
import { dayOf, timeOf } from '../state/format'
import { connection, useAnswer } from '../state/live'
import { zoneWord } from '../state/schedules'
import FirstSteps from './home/FirstSteps.vue'
import Overview from './home/Overview.vue'

/** The start page: everything in Corpo at one look. All numbers come from one answer, so they are all from the same moment. */
useTitle('Home - Corpo')
const answer = useAnswer<HomeAnswer>('/api/home')
const d = computed(() => answer.data)
const title = ref<HTMLElement | null>(null)
const box = ref<HTMLElement | null>(null)
const zone = zoneWord(Intl.DateTimeFormat().resolvedOptions().timeZone)

/** The end of the day and the end of a rest change the numbers, and no event tells of them. */
const next = computed(() => d.value ? Math.min(d.value.day.end, ...d.value.problems.list.flatMap(p => p.kind === 'model' ? [p.until] : [])) : Infinity)
let asked = 0
watch(now, at => {
  // The clock of the page can be wrong by a second. When the answer came too early, it is asked for again.
  if (at < next.value + 1000 || at - asked < 5000) return
  asked = at
  answer.reload()
})

const cardOf = (e: Element): string => e.closest<HTMLElement>('[data-card]')?.dataset.card ?? ''
/** The same task can stand in two cards, so the one in the same card comes first. */
function linkIn(card: string, at: string): HTMLElement | undefined {
  const links = [...box.value?.querySelectorAll<HTMLElement>('a') ?? []].filter(a => a.getAttribute('href') === at)
  return links.find(a => cardOf(a) === card) ?? links[0]
}

// What has the focus can go away, such as an answered question or a run that ended. The next question takes the focus, or the title of the page.
watch(d, async () => {
  const had = document.activeElement
  if (!had || !box.value?.contains(had)) return
  const [card, at] = [cardOf(had), had.getAttribute('href')]
  await nextTick()
  if (document.activeElement !== document.body) return
  const to = (at && linkIn(card, at)) || (card === 'needs' && box.value?.querySelector<HTMLElement>('[data-needs-title]')) || title.value
  to?.focus({ preventScroll: true })
})

let used = { card: '', at: '' }
function use(e: MouseEvent) {
  const el = e.target as HTMLElement
  const link = el.closest('a') ?? el.closest('tr')?.querySelector('a')
  used = { card: link ? cardOf(link) : '', at: link?.getAttribute('href') ?? '' }
}
onBeforeRouteLeave(to => {
  Object.assign(left, { known: true, top: box.value?.scrollTop ?? 0, card: '', at: '' }, used.at === to.fullPath ? used : {})
})
const isBack = left.known && useRouter().options.history.state.forward != null
watch(box, async () => {
  if (!box.value || !isBack) return
  await nextTick()
  // The chart draws itself once it knows its width.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!box.value) return
    box.value.scrollTop = left.top
    const to = (left.at && linkIn(left.card, left.at)) || title.value
    to?.focus({ preventScroll: true })
  }))
}, { flush: 'post', once: true })
</script>

<template>
  <main class="flex flex-col" data-name="Home">
    <PageBar><h1 ref="title" tabindex="-1" class="font-semibold text-sm outline-none">Home</h1><span v-if="d" class="truncate pl-1.5 text-muted-foreground text-xs tabular-nums" :title="`All times are in ${zone}`"><span v-if="connection.notice" class="text-ask" data-old>Last known state: </span><span data-n="today">{{ dayOf(now) }}</span>, <span data-n="clock">{{ timeOf(now) }}</span></span></PageBar>
    <Loading v-if="!d" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else ref="box" class="flex-1 overflow-y-auto bg-inset" data-home data-scroll @click.capture="use">
      <div class="mx-auto max-w-[110rem] p-4 max-md:p-3">
        <!-- Without any model the first steps say it. This is for a model that is there and cannot be used, such as one whose key was removed. -->
        <KeyCard v-if="d.hasModel" class="mb-3" />
        <FirstSteps v-if="!d.hasModel || !d.hasProject" :d="d" />
        <Overview v-else :d="d" @reload="answer.reload" />
      </div>
    </div>
  </main>
</template>
