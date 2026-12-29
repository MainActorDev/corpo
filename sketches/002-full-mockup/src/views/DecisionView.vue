<script setup lang="ts">
import { ArrowLeftIcon, CheckCircleIcon, Columns2Icon, Maximize2Icon, RefreshCwIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Suggestion } from '../elements/suggestion'
import { WebPreview, WebPreviewBody, WebPreviewNavigation } from '../elements/web-preview'
import DocBody from '../docs/DocBody.vue'
import AgentPortrait from '../parts/AgentPortrait.vue'
import Preview from '../parts/Preview.vue'
import ScaledPage from '../parts/ScaledPage.vue'
import { frozen, phone } from '../size'
import { askForNew, directions, pick, pickedDoc, question, threads, ui, undoPick } from '../state'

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
  <main v-if="ui.picked" class="overflow-y-auto" data-decided>
    <div class="mx-auto grid max-w-7xl items-center gap-10 lg:gap-14 px-5 py-10 md:min-h-full md:grid-cols-[1.7fr_1fr] md:px-10">
      <Preview v-if="pickedDoc" :doc="pickedDoc" class="aspect-[4/3] shadow-lg" @open="router.push(`/projects/${project}/design?doc=${pickedDoc}`)" />
      <div v-else class="grid grid-cols-2 gap-3 opacity-40"><Preview v-for="k in keys" :key="k" flat :doc="directions[k].doc" class="aspect-[3/4]" /></div>
      <div>
        <component :is="ui.picked === 'neither' ? RefreshCwIcon : CheckCircleIcon" :class="['size-8', ui.picked === 'neither' ? 'text-muted-foreground' : 'text-green-600 dark:text-green-400']" />
        <h1 ref="title" tabindex="-1" class="mt-4 text-balance font-semibold text-3xl tracking-tight outline-none">{{ ui.picked === 'neither' ? 'Two new directions are on the way' : `You picked ${ui.picked}` }}</h1>
        <div class="mt-6 flex items-center gap-4">
          <AgentPortrait :agent="ui.picked === 'neither' ? 'designer' : 'engineer'" class="size-14" />
          <p class="flex-1 text-muted-foreground"><template v-if="ui.picked === 'neither'">The Designer has your feedback and up to 15 more min. Then it asks you again.</template><template v-else-if="threads.page.status === 'waiting'">The Frontend Engineer builds it next, when the signup form is done.</template><template v-else>The Frontend Engineer is building it now.</template></p>
        </div>
        <div class="mt-8 flex flex-wrap gap-2">
          <Button data-go="home-decided" @click="router.push('/home')">Back to Home</Button>
          <Button variant="outline" data-to="/projects/landing/design" @click="router.push(`/projects/${project}/design`)">Open the thread</Button>
          <Button v-if="ui.picked !== 'neither'" variant="ghost" @click="undo">Undo</Button>
        </div>
      </div>
    </div>
  </main>

  <main v-else class="flex flex-col bg-muted/60">
    <header class="flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-background px-3 py-2 md:px-5">
      <Button variant="ghost" size="icon-sm" aria-label="Back" data-to="/projects/landing/design" @click="back"><ArrowLeftIcon /></Button>
      <AgentPortrait agent="designer" class="size-10" />
      <h1 class="min-w-40 flex-1 text-balance font-semibold leading-tight tracking-tight md:text-lg">{{ question(threads.design) }}</h1>
      <div class="flex rounded-lg bg-muted p-1 max-md:w-full" role="group" aria-label="View">
        <template v-if="phone">
          <button v-for="k in keys" :key="k" type="button" :aria-pressed="current === k" :class="['h-11 flex-1 rounded-md text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', current === k ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground']" @click="slide(k)">{{ k }}, {{ directions[k].name.toLowerCase() }}</button>
        </template>
        <template v-else>
          <button v-for="v in (['both', 'A', 'B'] as const)" :key="v" type="button" :aria-pressed="view === v" :data-view="v" :class="['flex h-8 items-center gap-2 rounded-md px-3 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', view === v ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground']" @click="setView(v)"><Columns2Icon v-if="v === 'both'" class="size-4" />{{ v === 'both' ? 'Side by side' : `Only ${v}` }}</button>
        </template>
      </div>
      <Button v-if="!phone" variant="outline" @click="giving = true">Neither, give feedback</Button>
    </header>

    <div ref="swipe" data-swipe :class="phone ? 'flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]' : 'grid min-h-0 flex-1 auto-cols-fr grid-flow-col gap-5 p-5'" @scroll.passive="onSwipe">
      <section v-for="k in shown" :key="k" :aria-label="`Direction ${k}, ${directions[k].name}`" :class="phone ? 'flex w-full shrink-0 snap-center flex-col p-3' : 'flex min-h-0 flex-col'" :data-direction="k">
        <WebPreview class="min-h-0 flex-1 overflow-hidden rounded-xl shadow-lg">
          <WebPreviewNavigation v-if="!phone" class="gap-3 py-2 pr-2 pl-4">
            <span class="font-semibold text-xl">{{ k }}</span>
            <p class="flex-1 text-sm"><span class="font-medium">{{ directions[k].name }}</span><span v-if="k === 'A'" class="ml-3 text-muted-foreground">The Designer suggests this one</span></p>
            <Button v-if="view === 'both'" variant="ghost" size="icon-sm" :aria-label="`Show only ${k}, larger`" @click="setView(k)"><Maximize2Icon /></Button>
          </WebPreviewNavigation>
          <WebPreviewBody class="min-h-0">
            <div class="h-full overflow-y-auto" tabindex="0" role="region" :aria-label="`Page ${k}, scroll to see all of it`"><div inert><ScaledPage :width="1200"><DocBody :doc="directions[k].doc" /></ScaledPage></div></div>
          </WebPreviewBody>
        </WebPreview>
        <div v-if="!phone" class="flex shrink-0 items-center gap-4 pt-4">
          <p class="flex-1 text-muted-foreground text-sm">{{ directions[k].line }}</p>
          <Button size="lg" :variant="view === 'both' && k === 'B' ? 'outline' : 'default'" :data-choose="k" data-go="decided" @click="pick(k)">Pick {{ k }}</Button>
        </div>
      </section>
    </div>

    <footer v-if="phone" class="shrink-0 space-y-1 border-t bg-background px-4 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <p class="pb-2 text-center text-muted-foreground text-sm">{{ directions[current].line }}</p>
      <Button size="lg" class="w-full" :data-choose="current" @click="pick(current)">Pick {{ current }}</Button>
      <Button variant="ghost" class="w-full" @click="giving = true">Neither, give feedback</Button>
    </footer>

    <Sheet v-model:open="giving">
      <SheetContent :side="phone ? 'bottom' : 'right'" :class="['gap-0 p-6', !phone && 'sm:max-w-md']">
        <SheetTitle class="pr-8 text-xl tracking-tight">What should change?</SheetTitle>
        <SheetDescription class="mt-2">The Designer draws two new directions from your feedback. It gets up to 15 more min, then asks you again.</SheetDescription>
        <Textarea v-model="feedback" class="mt-5 min-h-32" placeholder="Tell the Designer what you miss" aria-label="Your feedback" />
        <div class="mt-3 flex flex-wrap gap-2"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" @click="add" /></div>
        <div class="mt-6 flex gap-2"><Button :disabled="!feedback.trim()" @click="sendFeedback">Send feedback</Button><Button variant="ghost" @click="giving = false">Cancel</Button></div>
      </SheetContent>
    </Sheet>
  </main>
</template>
