<script setup lang="ts">
import type { DocId, FileInfo, Thread } from '../../state'
import { ArrowLeftIcon, UserRoundIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, ref } from 'vue'
import DocBody from '../../docs/DocBody.vue'
import Head from '../../parts/Head.vue'
import RoleMark from '../../parts/RoleMark.vue'
import CopyText from '../../parts/run/CopyText.vue'
import RunId from '../../parts/run/RunId.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import ScaledPage from '../../parts/ScaledPage.vue'
import { phone } from '../../size'
import { agents, approveFile, bytes, commentFile, docs, fileOf, paths, sizeOf, undoApprove } from '../../state'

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
const facts = computed(() => [['path', paths[props.doc]!], ['made by', maker.value.name], ['version', `v${at.value} of ${latest.value}`], ['length', `${sizeOf(props.doc).lines} lines`], ['size', bytes(sizeOf(props.doc).bytes)]])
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
    <header class="flex min-h-12 shrink-0 items-center gap-2.5 border-b px-3" data-name="File bar">
      <Button variant="ghost" size="icon-sm" aria-label="Back to files" v-to="`/projects/${project}/files`"><ArrowLeftIcon /></Button>
      <RoleMark :agent="docs[doc].by" class="size-7 max-md:hidden" />
      <div class="flex-1"><h1 class="truncate font-semibold text-sm leading-5">{{ docs[doc].title }}</h1><p class="data truncate text-muted-foreground">{{ paths[doc] }}</p></div>
      <StatusLabel role="status" :status="state === 'waiting' ? 'review' : state" data-file-state />
    </header>
    <div class="flex min-h-0 flex-1 max-lg:flex-col max-lg:overflow-y-auto">
      <div class="flex-1 overflow-y-auto bg-inset p-6 max-lg:flex-none max-lg:overflow-visible max-md:p-3" data-name="Paper">
        <p v-if="at < latest" class="mx-auto mb-3 flex max-w-3xl items-center gap-3 text-[13px]"><span class="flex-1">Version {{ at }}, replaced by version {{ latest }}</span><Button size="sm" variant="outline" @click="chosen = 0">Show the newest</Button></p>
        <div class="mx-auto max-w-3xl overflow-hidden rounded-md border bg-card">
          <ScaledPage v-if="isPage" :width="1200"><DocBody :doc="doc" /></ScaledPage>
          <ScaledPage v-else :width="phone ? 520 : 600"><DocBody :doc="doc" :version="at" class="p-11 max-md:p-8" /></ScaledPage>
        </div>
      </div>
      <aside class="flex w-96 shrink-0 flex-col border-l max-lg:w-full max-lg:border-t max-lg:border-l-0" data-name="Review">
        <div class="flex-1 overflow-y-auto max-lg:flex-none">
          <section class="pb-2" data-name="About"><Head title="File"><Button size="sm" variant="ghost" class="-mr-2" v-to="`/projects/${project}/${thread.id}`">Thread</Button></Head>
            <dl class="data"><div v-for="[k, v] in facts" :key="k" class="flex min-h-7 items-center px-4"><dt class="w-20 text-muted-foreground">{{ k }}</dt><dd class="truncate"><CopyText v-if="k === 'path'" :text="v" what="the path" /><template v-else>{{ v }}</template></dd></div><div class="flex min-h-7 items-center px-4"><dt class="w-20 text-muted-foreground">run</dt><dd><RunId :thread="thread.id" /></dd></div></dl>
          </section>
          <section class="border-t" data-name="Versions">
            <Head title="Versions" :count="file.versions.length" />
            <ul class="divide-y divide-border/60 border-t">
              <li v-for="v in [...file.versions].reverse()" :key="v.n"><button type="button" :aria-pressed="at === v.n" :data-version="v.n" :class="['tap flex min-h-9 w-full items-center gap-3 px-4 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', at === v.n ? 'bg-foreground/[0.07]' : 'hover:bg-foreground/[0.035]']" @click="chosen = v.n"><span class="data w-5">v{{ v.n }}</span><span class="flex-1 truncate">{{ v.note }}</span><span class="data text-muted-foreground">{{ v.time }}</span></button></li>
            </ul>
          </section>
          <section class="border-t" data-name="Comments">
            <Head title="Comments" :count="file.comments.length" />
            <ul class="space-y-3 px-4 pb-4">
              <li v-for="(c, i) in file.comments" :key="i" class="flex gap-2.5 text-[13px]"><RoleMark v-if="c.by !== 'you'" :agent="c.by" /><span v-else class="flex size-5 shrink-0 items-center justify-center rounded-[3px] bg-foreground text-background"><UserRoundIcon class="size-3" /></span><div class="flex-1"><p class="text-muted-foreground text-xs leading-5">{{ c.by === 'you' ? 'You' : agents[c.by]!.name }}<span class="data ml-2">{{ c.time }}</span></p><p class="leading-5">{{ c.text }}</p></div></li>
            </ul>
          </section>
        </div>
        <div class="shrink-0 border-t p-3" data-name="Your answer">
          <Textarea v-model="text" class="min-h-14 text-[13px] shadow-none max-md:text-base" :placeholder="asking ? 'What should change?' : 'Add a comment'" :aria-label="asking ? 'What should change' : 'Comment'" />
          <div class="mt-2 flex flex-wrap gap-2">
            <template v-if="asking"><Button :disabled="!text.trim()" @click="send">Send to the {{ maker.name }}</Button><Button variant="ghost" @click="asking = false">Cancel</Button></template>
            <Button v-else-if="text.trim()" @click="send">Comment</Button>
            <Button v-else-if="state === 'approved' && !picked" variant="ghost" @click="undoApprove(doc, thread.id)">Take back the approval</Button>
            <template v-else-if="state !== 'approved'"><Button @click="approveFile(doc, thread.id)">Approve</Button><Button v-if="state === 'waiting'" variant="outline" @click="asking = true">Ask for changes</Button><p v-else class="self-center text-[13px] text-muted-foreground">The {{ maker.name }} has your note.</p></template>
          </div>
        </div>
      </aside>
    </div>
  </main>
</template>
