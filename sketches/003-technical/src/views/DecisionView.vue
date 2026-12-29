<script setup lang="ts">
import { ArrowLeftIcon, CheckCircleIcon, Maximize2Icon, RefreshCwIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Suggestion } from '../elements/suggestion'
import DocBody from '../docs/DocBody.vue'
import RoleMark from '../parts/RoleMark.vue'
import Preview from '../parts/Preview.vue'
import RunId from '../parts/run/RunId.vue'
import Segments from '../parts/Segments.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import ScaledPage from '../parts/ScaledPage.vue'
import { frozen, phone } from '../size'
import { agents, askForNew, bytes, directions, elapsedOf, fileOf, paths, pick, pickedDoc, question, sizeOf, span, threads, ui, undoPick } from '../state'

const props = defineProps<{ project: string }>()
type Key = 'A' | 'B'
const keys: Key[] = ['A', 'B']
const route = useRoute()
const router = useRouter()
const asked = route.query.view
const view = ref<Key | 'both'>(asked === 'A' || asked === 'B' ? asked : 'both')
const current = ref<Key>(asked === 'B' ? 'B' : 'A')
const shown = computed(() => frozen.on && phone.value ? [current.value] : phone.value || view.value === 'both' ? keys : [view.value])
const giving = ref(route.query.neither === '1')
const feedback = ref('')
const swipe = ref<HTMLElement | null>(null)
const title = ref<HTMLElement | null>(null)
const latest = (k: Key) => fileOf(directions[k].doc).versions.at(-1)!
const after = computed(() => ui.picked === 'neither' ? threads.design : threads.page)
const ideas = ['Too much text', 'More of the console', 'Calmer colours', 'Mix A and B']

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
onMounted(() => phone.value && slide(current.value, false))
function add(idea: string) {
  feedback.value = [feedback.value.trim(), idea].filter(Boolean).join('. ')
}
function sendFeedback() {
  giving.value = false
  askForNew(feedback.value.trim())
}
function undo() {
  undoPick()
  view.value = 'both'
}
watch(() => ui.picked, p => p && nextTick(() => title.value?.focus()))
watch(() => route.query.view, v => (v === 'A' || v === 'B') && (setView(v), phone.value && slide(v)))
const back = () => window.history.state?.back ? router.back() : router.push(`/projects/${props.project}/design`)
</script>

<template>
  <!-- After the answer: what was decided and what happens next -->
  <main v-if="ui.picked" class="flex flex-col" data-decided>
    <div class="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
      <div class="flex-1 bg-inset p-6 max-lg:flex-none max-md:p-3">
        <div v-if="pickedDoc" class="flex h-full flex-col overflow-hidden rounded-md border bg-card"><p class="data flex min-h-9 items-center gap-4 border-b px-3"><span class="flex-1 truncate">{{ paths[pickedDoc] }}</span><span class="text-muted-foreground">{{ sizeOf(pickedDoc).lines }} lines</span></p><Preview :doc="pickedDoc" class="aspect-auto min-h-72 flex-1 rounded-none ring-0" @open="router.push(`/projects/${project}/design?doc=${pickedDoc}`)" /></div>
        <div v-else class="grid grid-cols-2 gap-3 opacity-40"><Preview v-for="k in keys" :key="k" flat :doc="directions[k].doc" class="aspect-[3/4]" /></div>
      </div>
      <aside class="w-104 shrink-0 border-l max-lg:w-full max-lg:border-t max-lg:border-l-0">
        <div class="border-b px-5 py-5">
          <h1 ref="title" tabindex="-1" class="flex items-center gap-2.5 text-balance font-semibold text-xl tracking-tight outline-none"><component :is="ui.picked === 'neither' ? RefreshCwIcon : CheckCircleIcon" :class="['size-5 shrink-0', ui.picked === 'neither' ? 'text-muted-foreground' : 'text-ok']" />{{ ui.picked === 'neither' ? 'Two new directions are on the way' : `You picked ${ui.picked}` }}</h1>
          <p class="mt-2 text-[13px] text-muted-foreground leading-5"><template v-if="ui.picked === 'neither'">The Designer has your feedback and up to 15 more min. Then it asks you again.</template><template v-else-if="threads.page.status === 'waiting'">The Frontend Engineer builds it next, when the signup form is done.</template><template v-else>The Frontend Engineer is building it now.</template></p>
        </div>
        <RouterLink :to="`/projects/${project}/${after.id}`" class="flex min-h-13 items-center gap-3 border-b px-5 text-[13px] outline-none hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"><RoleMark :agent="after.agent" class="size-7" /><span class="flex-1"><span class="block font-medium">{{ after.title }}</span><span class="block text-muted-foreground text-xs">{{ agents[after.agent]!.name }}, limit <span class="data">{{ span(after.limit * 60) }}</span></span></span><StatusLabel :status="after.status" /></RouterLink>
        <div class="flex flex-wrap gap-2 px-5 py-4">
          <Button data-go="home-decided" @click="router.push('/home')">Back to Home</Button>
          <Button variant="outline" data-to="/projects/landing/design" @click="router.push(`/projects/${project}/design`)">Open the thread</Button>
          <Button v-if="ui.picked !== 'neither'" variant="ghost" @click="undo">Undo</Button>
        </div>
      </aside>
    </div>
  </main>

  <main v-else class="flex flex-col" data-name="Decision">
    <header class="flex min-h-14 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1.5">
      <Button variant="ghost" size="icon-sm" aria-label="Back" data-to="/projects/landing/design" @click="back"><ArrowLeftIcon /></Button>
      <RoleMark agent="designer" class="size-7" />
      <div class="min-w-40 flex-1"><h1 class="text-balance font-semibold text-base leading-5">{{ question(threads.design) }}</h1><p class="data flex items-center gap-4 text-muted-foreground max-md:hidden"><span class="font-sans text-xs">{{ agents.designer!.name }}</span><RunId thread="design" /><span>{{ span(elapsedOf('design')) }}</span></p></div>
      <Segments v-if="phone" :model-value="current" label="View" class="w-full [&>button]:flex-1" :options="keys.map(k => [k, `${k}, ${directions[k].name.toLowerCase()}`] as const)" @update:model-value="k => slide(k)" />
      <Segments v-else :model-value="view" label="View" :options="[['both', 'Side by side'], ['A', 'Only A'], ['B', 'Only B']]" @update:model-value="setView" />
      <Button v-if="!phone" variant="outline" @click="giving = true">Neither, give feedback</Button>
    </header>

    <div ref="swipe" data-swipe :class="phone ? 'flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]' : 'grid min-h-0 flex-1 auto-cols-fr grid-flow-col divide-x'" @scroll.passive="onSwipe">
      <section v-for="k in shown" :key="k" :aria-label="`Direction ${k}, ${directions[k].name}`" :class="phone ? 'flex w-full shrink-0 snap-center flex-col' : 'flex min-h-0 flex-col'" :data-direction="k">
        <div v-if="!phone" class="flex min-h-12 shrink-0 items-center gap-3 border-b pr-2 pl-4">
          <span class="flex size-6 items-center justify-center rounded-[3px] bg-foreground font-semibold text-background text-sm">{{ k }}</span>
          <p class="flex-1 truncate text-sm"><span class="font-semibold">{{ directions[k].name }}</span><span v-if="k === 'A'" class="ml-3 text-[13px] text-muted-foreground">The Designer suggests this one</span></p>
          <Button v-if="view === 'both'" variant="ghost" size="icon-sm" :aria-label="`Show only ${k}, larger`" @click="setView(k)"><Maximize2Icon /></Button>
          <Button :variant="view === 'both' && k === 'B' ? 'outline' : 'default'" :data-choose="k" data-go="decided" @click="pick(k)">Pick {{ k }}</Button>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto bg-inset" tabindex="0" role="region" :aria-label="`Page ${k}, scroll to see all of it`"><div inert><ScaledPage :width="1200"><DocBody :doc="directions[k].doc" /></ScaledPage></div></div>
        <div class="shrink-0 border-t px-4 py-2">
          <p class="text-[13px] leading-5">{{ directions[k].line }}</p>
          <p class="data flex flex-wrap gap-x-4 text-muted-foreground"><span class="text-foreground">{{ paths[directions[k].doc] }}</span><span>v{{ latest(k).n }}, {{ latest(k).time }}</span><span>{{ sizeOf(directions[k].doc).lines }} lines</span><span class="max-md:hidden">{{ bytes(sizeOf(directions[k].doc).bytes) }}</span></p>
        </div>
      </section>
    </div>

    <footer v-if="phone" class="shrink-0 border-t bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <Button class="w-full" :data-choose="current" @click="pick(current)">Pick {{ current }}</Button>
      <Button variant="ghost" class="w-full" @click="giving = true">Neither, give feedback</Button>
    </footer>

    <Sheet v-model:open="giving">
      <SheetContent :side="phone ? 'bottom' : 'right'" :class="['gap-0 p-5', !phone && 'sm:max-w-md']">
        <SheetTitle class="pr-8 text-base">What should change?</SheetTitle>
        <SheetDescription class="mt-1 text-[13px] leading-5">The Designer draws two new directions from your feedback. It gets up to 15 more min, then asks you again.</SheetDescription>
        <Textarea v-model="feedback" class="mt-4 min-h-28 text-[13px] max-md:text-base" placeholder="Tell the Designer what you miss" aria-label="Your feedback" />
        <div class="mt-2.5 flex flex-wrap gap-1.5"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" @click="add" /></div>
        <div class="mt-5 flex gap-2"><Button :disabled="!feedback.trim()" @click="sendFeedback">Send feedback</Button><Button variant="ghost" @click="giving = false">Cancel</Button></div>
      </SheetContent>
    </Sheet>
  </main>
</template>
