<script setup lang="ts">
import type { AnswerAnswer, DecisionAnswer, UndoPickAnswer } from '../../../server/src/api-types.ts'
import { ArrowLeftIcon, EyeOffIcon, HistoryIcon, Maximize2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Suggestion } from '../elements/suggestion'
import { bytes, elapsed, span, timeOf } from '../state/format'
import { changed, useAnswer } from '../state/live'
import { useSending, useTyped } from '../state/sending'
import Failed from '../parts/Failed.vue'
import Loading from '../parts/Loading.vue'
import NotFound from '../parts/NotFound.vue'
import PageFrame from '../parts/PageFrame.vue'
import RoleMark from '../parts/RoleMark.vue'
import Segments from '../parts/Segments.vue'
import WebMark from '../parts/WebMark.vue'
import { phone } from '../size'
import Decided from './decision/Decided.vue'
import Rounds from './decision/Rounds.vue'

/** Two pages of the Designer, large, and the answer of the owner. */
const props = defineProps<{ project: string, decision: string }>()
type Key = 'A' | 'B'
const keys: Key[] = ['A', 'B']
const route = useRoute()
const router = useRouter()
const url = computed(() => `/api/decisions/${encodeURIComponent(props.decision)}`)
const answer = useAnswer<DecisionAnswer>(url)
const a = computed(() => answer.data)
const missing = computed(() => ['not_found', 'bad_input'].includes(answer.problem?.code ?? '') || !!a.value && a.value.project.id !== props.project)
const of = (k: Key) => a.value!.decision.directions[k === 'A' ? 0 : 1]
useTitle(() => `${!a.value ? 'Decision' : a.value.open ? 'Compare and pick' : a.value.thread.title} - Corpo`)

const asked = route.query.view
const view = ref<Key | 'both'>(asked === 'A' || asked === 'B' ? asked : 'both')
const current = ref<Key>(asked === 'B' ? 'B' : 'A')
const screen = ref<'laptop' | 'phone'>('laptop')
const shown = computed(() => phone.value || view.value === 'both' ? keys : [view.value])
const swipe = ref<HTMLElement | null>(null)
function setView(v: Key | 'both') {
  view.value = v
  if (v !== 'both')
    current.value = v
}
function slide(k: Key, smooth = true) {
  current.value = k
  swipe.value?.scrollTo({ left: k === 'A' ? 0 : swipe.value.scrollWidth, behavior: smooth ? 'smooth' : 'instant' })
}
function onSwipe() {
  const el = swipe.value
  if (phone.value && el)
    current.value = el.scrollLeft > el.clientWidth / 2 ? 'B' : 'A'
}
// The box is there only after the first answer.
watch(swipe, el => el && phone.value && slide(current.value, false), { flush: 'post' })

const name = computed(() => `decide:${props.decision}`)
const { busy, problem, send } = useSending(name)
const undoing = useSending(() => `undo:${props.decision}`)
const feedback = useTyped(name)
const ideas = ['Too much text', 'Calmer colours', 'Mix A and B']
const giving = ref(route.query.neither === '1')
const history = ref(false)
const picking = ref<Key | null>(null)
const confirming = computed({ get: () => picking.value !== null, set: v => { if (!v) picking.value = null } })
/** What this page sent last, so that an answer from another tab can be told from its own. */
const sent = ref<Key | 'neither' | null>(null)
const late = ref(false)

const touched = () => {
  const p = `/api/projects/${props.project}`
  return [url.value, '/api/questions', '/api/projects', p, `${p}/posts`, `${p}/files`, `${p}/requests`, `/api/threads/${a.value!.thread.id}`]
}
function add(idea: string) {
  feedback.value = [feedback.value.trim(), idea].filter(Boolean).join('. ')
}
async function decide(pick: Key | 'neither') {
  if (busy.value)
    return
  sent.value = pick
  const done = await send<AnswerAnswer>(`${url.value}/answer`, pick === 'neither' ? { pick, feedback: feedback.value.trim() } : { pick })
  if (done) {
    if (pick === 'neither')
      feedback.value = ''
    changed(touched(), done.asOf)
  }
  else if (problem.value?.code === 'already_answered') {
    late.value = true
    feedback.value = ''
    problem.value = null
    answer.reload()
  }
}
function ask(k: Key) {
  problem.value = null
  picking.value = k
}
async function undo() {
  const done = await undoing.send<UndoPickAnswer>(`${url.value}/undo`)
  if (done)
    changed(touched(), done.asOf)
  else answer.reload()
}

const focusTitle = () => document.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true })
onMounted(() => void nextTick(focusTitle))
watch(() => a.value?.decision.id, () => void nextTick(focusTitle))
// The answer changes the whole page: what was open over it goes away, and the focus goes to the new title.
watch(() => a.value && [a.value.decision.id, a.value.open] as const, async (now, before) => {
  if (!now || !before || now[0] !== before[0] || now[1] === before[1])
    return
  if (now[1]) {
    sent.value = null
    late.value = false
    view.value = 'both'
  }
  else if (a.value!.decision.answer && a.value!.decision.answer.pick !== sent.value) { late.value = true }
  giving.value = false
  picking.value = null
  history.value = false
  await nextTick()
  // A dialog gives the focus back to its button when it is closed, and that button is gone.
  setTimeout(focusTitle, 50)
})
watch(() => props.decision, () => {
  late.value = false
  sent.value = null
  giving.value = false
  picking.value = null
  view.value = 'both'
})
const back = () => (window.history.state as { back?: string } | null)?.back ? router.back() : router.push(`/projects/${props.project}/${a.value?.thread.id ?? ''}`)
</script>

<template>
  <main v-if="missing || !a" class="flex flex-col">
    <NotFound v-if="missing" what="There is no such decision in this project." :to="`/projects/${project}`" back="Open the project chat" />
    <Loading v-else :problem="answer.problem" @retry="answer.reload" />
  </main>
  <Decided v-else-if="!a.open" v-model:view="screen" :answer="a" :late="late" :problem="undoing.problem.value" :busy="undoing.busy.value" @undo="undo" />

  <main v-else class="flex flex-col" data-name="Decision">
    <header class="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5">
      <Button variant="ghost" size="icon-sm" aria-label="Back" @click="back"><ArrowLeftIcon /></Button>
      <RoleMark :name="a.task.agent.name" class="size-7" />
      <div class="min-w-40 flex-1">
        <h1 tabindex="-1" data-title class="max-h-25 overflow-y-auto whitespace-pre-wrap text-balance font-semibold text-base leading-5 outline-none [overflow-wrap:anywhere]">{{ a.text }}</h1>
        <p class="data flex flex-wrap items-center gap-x-4 text-muted-foreground"><span class="font-sans text-xs max-md:hidden">{{ a.task.agent.name }}</span><span class="max-md:hidden">{{ span(elapsed(a.task)) }}</span><span class="max-md:hidden">asked {{ timeOf(a.askedAt) }}</span><span v-if="a.decision.round > 1" data-round-now>round {{ a.decision.round }}</span><span v-if="!a.decision.looked" class="flex items-center gap-1.5 font-sans text-xs" data-not-looked><EyeOffIcon class="size-3.5 shrink-0" />The Designer could not look at its pages</span></p>
      </div>
      <Button v-if="a.earlier.length || a.undone.length" variant="ghost" :size="phone ? 'icon-sm' : 'default'" :aria-label="phone ? 'Earlier answers' : undefined" data-history @click="history = true"><HistoryIcon /><template v-if="!phone">Earlier answers</template></Button>
      <Segments v-if="phone" :model-value="current" label="View" class="w-full [&>button]:min-w-0 [&>button]:flex-1 [&>button]:shrink" :options="keys.map(k => [k, `Page ${k}`] as const)" @update:model-value="k => slide(k)" />
      <Segments v-else :model-value="view" label="View" :options="[['both', 'Side by side'], ['A', 'Only A'], ['B', 'Only B']]" @update:model-value="setView" />
      <Segments v-model="screen" label="Screen" :class="phone && 'w-full [&>button]:flex-1'" :options="[['laptop', 'Laptop'], ['phone', 'Phone']]" />
      <Button v-if="!phone" variant="outline" @click="giving = true">Neither, give feedback</Button>
    </header>

    <div ref="swipe" data-swipe :class="phone ? 'relative flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]' : 'grid min-h-0 flex-1 auto-cols-fr grid-flow-col divide-x'" @scroll.passive="onSwipe">
      <section v-for="k in shown" :key="k" :aria-label="`Direction ${k}, ${of(k).name}`" :class="phone ? 'flex w-full shrink-0 snap-center flex-col' : 'flex min-h-0 flex-col'" :data-direction="k">
        <div v-if="!phone" class="flex min-h-12 shrink-0 items-center gap-3 border-b pr-2 pl-4">
          <span class="flex size-6 items-center justify-center rounded-[3px] bg-foreground font-semibold text-background text-sm">{{ k }}</span>
          <p class="flex-1 truncate font-semibold text-sm">{{ of(k).name }}</p>
          <Button v-if="view === 'both'" variant="ghost" size="icon-sm" :aria-label="`Show only ${k}, larger`" @click="setView(k)"><Maximize2Icon /></Button>
          <Button :variant="view === 'both' && k === 'B' ? 'outline' : 'default'" :data-choose="k" @click="ask(k)">Pick {{ k }}</Button>
        </div>
        <div class="min-h-0 flex-1"><PageFrame :key="of(k).versionId" :version-id="of(k).versionId" :view="screen" :title="`Page ${k}, ${of(k).name}`" :pictures="of(k).pictures" /></div>
        <div class="max-h-32 shrink-0 overflow-y-auto border-t px-4 py-2" tabindex="0" role="region" :aria-label="`About page ${k}`">
          <p class="text-[13px] leading-5 [overflow-wrap:anywhere]"><span v-if="phone" class="font-semibold">{{ of(k).name }}. </span>{{ of(k).line }}</p>
          <p class="data flex flex-wrap items-center gap-x-4 text-muted-foreground"><span class="text-foreground">{{ of(k).path }}</span><span>v{{ of(k).version }}, {{ timeOf(of(k).createdAt) }}</span><span>{{ of(k).lines }} lines</span><span class="max-md:hidden">{{ bytes(of(k).size) }}</span><WebMark v-if="of(k).untrusted" class="font-sans" /></p>
        </div>
      </section>
    </div>

    <footer v-if="phone" class="shrink-0 border-t bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <Button class="w-full" :data-choose="current" @click="ask(current)">Pick {{ current }}</Button>
      <Button variant="ghost" class="w-full" @click="giving = true">Neither, give feedback</Button>
    </footer>

    <Dialog v-model:open="confirming">
      <DialogContent class="sm:max-w-md" data-confirm>
        <template v-if="picking">
          <DialogHeader><DialogTitle>Pick {{ picking }}, {{ of(picking).name }}?</DialogTitle><DialogDescription>Only this page is handed on to whoever works next. Page {{ picking === 'A' ? 'B' : 'A' }} stays in the files, but nobody works with it. You can undo this until the next step starts.</DialogDescription></DialogHeader>
          <Failed :problem="problem" :busy="busy" what="Not saved yet." @again="decide(picking)" />
          <DialogFooter><DialogClose as-child><Button variant="outline">Cancel</Button></DialogClose><Button :disabled="busy" data-yes @click="decide(picking)">Pick {{ picking }}</Button></DialogFooter>
        </template>
      </DialogContent>
    </Dialog>

    <Sheet v-model:open="giving">
      <SheetContent :side="phone ? 'bottom' : 'right'" :class="['gap-0 p-5', !phone && 'sm:max-w-md']" data-neither>
        <SheetTitle class="pr-8 text-base">What should change?</SheetTitle>
        <SheetDescription class="mt-1 text-[13px] leading-5">The Designer draws two new directions from your feedback. It gets more time for that, then asks you again.</SheetDescription>
        <Textarea v-model="feedback" maxlength="8000" class="mt-4 max-h-72 min-h-28 text-[13px] max-md:text-base" placeholder="Tell the Designer what you miss" aria-label="Your feedback" />
        <div class="mt-2.5 flex flex-wrap gap-1.5"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" @click="add" /></div>
        <Failed class="mt-3" :problem="problem" :busy="busy" what="Not sent yet." @again="decide('neither')" />
        <div class="mt-5 flex gap-2"><Button :disabled="!feedback.trim() || busy" @click="decide('neither')">Send feedback</Button><Button variant="ghost" @click="giving = false">Cancel</Button></div>
      </SheetContent>
    </Sheet>

    <Sheet v-model:open="history">
      <SheetContent :side="phone ? 'bottom' : 'right'" :class="['gap-0 overflow-y-auto pb-4', phone ? 'max-h-[80vh]' : 'sm:max-w-md']" data-rounds><SheetTitle class="px-4 pt-4 pr-12 pb-2 text-base">Earlier answers</SheetTitle><SheetDescription class="sr-only">What you were asked and answered before</SheetDescription><Rounds :answer="a" /></SheetContent>
    </Sheet>
  </main>
</template>
