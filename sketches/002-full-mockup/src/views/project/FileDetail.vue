<script setup lang="ts">
import type { DocId, FileInfo, Thread } from '../../state'
import { ArrowLeftIcon, CheckCircleIcon, ClockIcon, RefreshCwIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, ref } from 'vue'
import DocBody from '../../docs/DocBody.vue'
import AgentPortrait from '../../parts/AgentPortrait.vue'
import ScaledPage from '../../parts/ScaledPage.vue'
import { phone } from '../../size'
import { agents, approveFile, commentFile, docs, fileOf, undoApprove } from '../../state'

/** One result, large, with its versions, comments and the owner's answer. */
const props = defineProps<{ project: string, doc: DocId, thread: Thread, state: FileInfo['state'] }>()
const file = computed(() => fileOf(props.doc))
const maker = computed(() => agents[docs[props.doc].by]!)
const isPage = computed(() => props.doc.startsWith('direction'))
const picked = computed(() => props.thread.id === 'design')
const latest = computed(() => file.value.versions.length)
const chosen = ref(0)
const at = computed(() => chosen.value || latest.value)
const text = ref('')
const asking = ref(false)
const marks = {
  waiting: { icon: ClockIcon, word: 'Waits for your answer', tint: 'text-yellow-600 dark:text-yellow-400' },
  approved: { icon: CheckCircleIcon, word: 'Approved', tint: 'text-green-600 dark:text-green-400' },
  changes: { icon: RefreshCwIcon, word: 'Changes asked', tint: 'text-muted-foreground' },
}
function send() {
  if (!text.value.trim())
    return
  commentFile(props.doc, props.thread.id, text.value.trim(), asking.value)
  text.value = ''
  asking.value = false
}
</script>

<template>
  <main class="flex flex-col" data-name="File" data-file>
    <header class="flex min-h-14 shrink-0 items-center gap-3 border-b px-3 md:px-5" data-name="File bar">
      <Button variant="ghost" size="icon-sm" aria-label="Back to files" v-to="`/projects/${project}/files`"><ArrowLeftIcon /></Button>
      <h1 class="flex-1 truncate font-semibold">{{ docs[doc].title }}</h1>
      <span class="flex shrink-0 items-center gap-1.5 text-muted-foreground text-sm" role="status" data-file-state><component :is="marks[state].icon" :class="['size-4', marks[state].tint]" />{{ marks[state].word }}</span>
    </header>
    <div class="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
      <div class="flex-1 overflow-y-auto bg-muted p-8 max-lg:flex-none max-lg:overflow-visible max-md:p-3" data-name="Paper">
        <p v-if="at < latest" class="mx-auto mb-4 flex max-w-3xl items-center gap-3 text-sm"><span class="flex-1">Version {{ at }}, replaced by version {{ latest }}</span><Button size="sm" variant="outline" @click="chosen = 0">Show the newest</Button></p>
        <div :class="['mx-auto max-w-3xl overflow-hidden rounded-xl bg-card shadow-lg ring-1 ring-border', at < latest && 'opacity-75']">
          <ScaledPage v-if="isPage" :width="1200"><DocBody :doc="doc" /></ScaledPage>
          <ScaledPage v-else :width="phone ? 520 : 600"><DocBody :doc="doc" :version="at" class="p-11 max-md:p-8" /></ScaledPage>
        </div>
      </div>
      <aside class="flex w-88 shrink-0 flex-col border-l max-lg:w-full max-lg:border-t max-lg:border-l-0" data-name="Review">
        <div class="flex-1 space-y-7 overflow-y-auto p-6 max-lg:flex-none max-md:p-4">
          <div class="flex items-center gap-3"><AgentPortrait :agent="docs[doc].by" class="size-12" /><div class="flex-1"><p class="font-medium">{{ maker.name }}</p><p class="text-muted-foreground text-sm">{{ docs[doc].meta }}</p></div><Button size="sm" variant="ghost" v-to="`/projects/${project}/${thread.id}`">Thread</Button></div>
          <section v-if="!picked" data-name="Versions">
            <h2 class="font-semibold text-sm">Versions</h2>
            <ul class="mt-2">
              <li v-for="v in [...file.versions].reverse()" :key="v.n"><button type="button" :aria-pressed="at === v.n" :data-version="v.n" :class="['tap -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2 text-left text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', at === v.n ? 'bg-muted' : 'hover:bg-accent']" @click="chosen = v.n"><span :class="['flex size-7 shrink-0 items-center justify-center rounded-full font-medium text-xs tabular-nums', at === v.n ? 'bg-foreground text-background' : 'bg-muted']">{{ v.n }}</span><span class="flex-1">{{ v.note }}</span><span class="text-muted-foreground text-xs tabular-nums">{{ v.time }}</span></button></li>
            </ul>
          </section>
          <section data-name="Comments">
            <h2 class="font-semibold text-sm">Comments</h2>
            <p v-if="!file.comments.length" class="mt-2 text-muted-foreground text-sm">None yet.</p>
            <ul v-else class="mt-3 space-y-4">
              <li v-for="(c, i) in file.comments" :key="i" class="flex gap-3 text-sm"><AgentPortrait v-if="c.by !== 'you'" :agent="c.by" class="size-8" /><span v-else class="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground font-medium text-[0.6875rem] text-background">You</span><div class="flex-1"><p class="text-muted-foreground text-xs">{{ c.by === 'you' ? 'You' : agents[c.by]!.name }}, {{ c.time }}</p><p class="mt-0.5 leading-relaxed">{{ c.text }}</p></div></li>
            </ul>
          </section>
        </div>
        <div class="shrink-0 border-t p-4" data-name="Your answer">
          <Textarea v-model="text" class="min-h-16 max-md:text-base" :placeholder="asking ? 'What should change?' : 'Add a comment'" :aria-label="asking ? 'What should change' : 'Comment'" />
          <div class="mt-3 flex flex-wrap gap-2">
            <template v-if="asking"><Button :disabled="!text.trim()" @click="send">Send to the {{ maker.name }}</Button><Button variant="ghost" @click="asking = false">Cancel</Button></template>
            <Button v-else-if="text.trim()" @click="send">Comment</Button>
            <Button v-else-if="state === 'approved' && !picked" variant="ghost" @click="undoApprove(doc, thread.id)">Take back the approval</Button>
            <template v-else-if="state !== 'approved'"><Button @click="approveFile(doc, thread.id)">Approve</Button><Button v-if="state === 'waiting'" variant="outline" @click="asking = true">Ask for changes</Button><p v-else class="self-center text-muted-foreground text-sm">The {{ maker.name }} has your note.</p></template>
          </div>
        </div>
      </aside>
    </div>
  </main>
</template>
