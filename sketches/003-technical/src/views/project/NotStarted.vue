<script setup lang="ts">
import type { DocId, Thread } from '../../state'
import { ArrowRightIcon } from '@lucide/vue'
import { computed } from 'vue'
import { Conversation } from '../../elements/conversation'
import AgentMessage from '../../parts/AgentMessage.vue'
import Composer from '../../parts/Composer.vue'
import Head from '../../parts/Head.vue'
import RoleMark from '../../parts/RoleMark.vue'
import RunId from '../../parts/run/RunId.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import YouMessage from '../../parts/YouMessage.vue'
import { phone } from '../../size'
import { agents, docs, elapsedOf, model, paths, span, threads } from '../../state'

/** A thread that has no run yet: what it waits for, what it gets, and what it will do. */
const props = defineProps<{ project: string, thread: Thread }>()
const emit = defineEmits<{ doc: [doc: DocId] }>()
const before = computed(() => (props.thread.after ?? []).map(id => threads[id]))
const talk = computed(() => props.thread.items.filter(i => i.kind === 'you' || i.kind === 'say'))
const facts = computed(() => [['agent', agents[props.thread.agent]!.name], ['model', model.id], ['limit', span(props.thread.limit * 60)], ['delivers', props.thread.result ? paths[props.thread.result]! : 'src/**']])
</script>

<template>
  <div class="flex h-full flex-col">
    <Conversation :aria-label="thread.title" initial="top">
      <div class="border-b px-4 pt-3 pb-3"><p class="font-medium text-[15px] leading-5">Not started</p><p class="mt-0.5 text-[13px] text-muted-foreground">{{ thread.waitsFor }}</p></div>
      <dl class="data grid grid-cols-2 gap-x-6 border-b px-4 py-2"><div v-for="[k, v] in facts" :key="k" class="flex min-h-7 items-center gap-3"><dt class="w-14 text-muted-foreground">{{ k }}</dt><dd class="truncate">{{ v }}</dd></div></dl>
      <section class="border-b pb-1" data-name="Waits for">
        <Head title="Waits for" as="h3" :count="before.length" />
        <RouterLink v-for="b in before" :key="b.id" :to="`/projects/${project}/${b.id}`" class="tap flex min-h-10 flex-wrap items-center gap-x-3 border-t border-border/60 px-4 text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
          <RoleMark :agent="b.agent" /><span class="flex-1 truncate font-medium">{{ b.title }}</span><RunId :thread="b.id" /><span class="data w-11 text-right text-muted-foreground">{{ span(elapsedOf(b.id)) }}</span><StatusLabel :status="b.status" class="w-28" /><ArrowRightIcon class="size-3.5 text-muted-foreground" />
        </RouterLink>
      </section>
      <section class="pb-2" data-name="Plan">
        <Head title="What it will do" as="h3" :count="thread.plan?.length" />
        <ol><li v-for="(p, i) in thread.plan" :key="p" class="flex min-h-8 items-center gap-3 border-t border-border/60 px-4 text-[13px]"><span class="data w-4 text-right text-muted-foreground">{{ i + 1 }}</span>{{ p }}</li></ol>
      </section>
      <div v-if="thread.items.some(i => i.kind === 'handoff') || talk.length" class="space-y-4 border-t px-4 py-4">
        <template v-for="(it, i) in thread.items" :key="i">
          <p v-if="it.kind === 'handoff'" class="flex items-center gap-2 text-[13px]"><RoleMark :agent="it.from" class="size-4" />{{ agents[it.from]!.name }} handed over<button type="button" class="open tap data" data-handoff @click="emit('doc', it.doc)">{{ paths[it.doc] ?? docs[it.doc].title }}</button></p>
          <YouMessage v-else-if="it.kind === 'you'" :text="it.text" :files="it.files" :pending="it.pending" />
          <AgentMessage v-else-if="it.kind === 'say'" :by="it.by ?? thread.agent" :time="it.time" :text="it.text" :stream="it.stream" />
        </template>
      </div>
    </Conversation>
    <div class="shrink-0 border-t px-3 py-2.5"><Composer :project="project" :thread="thread.id" slim :placeholder="phone ? 'Reply' : `Tell the ${agents[thread.agent]!.name} before it starts`" /></div>
  </div>
</template>
