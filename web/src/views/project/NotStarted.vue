<script setup lang="ts">
import type { ThreadAnswer } from '../../../../server/src/api-types.ts'
import { ArrowRightIcon } from '@lucide/vue'
import { computed } from 'vue'
import { count, money, span, statusOf } from '../../state/format'
import { Conversation } from '../../elements/conversation'
import Head from '../../parts/Head.vue'
import StopTask from '../../parts/run/StopTask.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import YouMessage from '../../parts/YouMessage.vue'

/** A thread that has no run yet: what it waits for and what it will do. */
const props = defineProps<{ answer: ThreadAnswer & { task: NonNullable<ThreadAnswer['task']> } }>()
const task = computed(() => props.answer.task)
const gone = computed(() => task.value.waitsFor.filter(w => w.state === 'stopped' && !w.arrived))
const facts = computed(() => [['agent', task.value.agent.name], ['model', task.value.agent.model], ['limit', span(task.value.limit.ms)], ['at most', `${count(task.value.limit.tokens)} tokens${task.value.used.measured === 'none' ? '' : `, ${money(task.value.limit.costMicros)}`}`]])
</script>

<template>
  <div class="flex h-full flex-col">
    <Conversation :aria-label="answer.thread.title" initial="top">
      <div class="flex items-center gap-3 border-b px-4 pt-3 pb-3"><div class="flex-1"><p class="font-medium text-[15px] leading-5" data-doing>Not started</p><p class="mt-0.5 text-[13px] text-muted-foreground" data-waits>{{ gone.length ? `The files of "${gone[0]!.title}" will not come, because that task was stopped. This task cannot start.` : 'Starts when the files it needs are there' }}</p></div><StopTask :task="task" /></div>
      <dl class="data grid grid-cols-2 gap-x-6 border-b px-4 py-2 max-md:grid-cols-1"><div v-for="[k, v] in facts" :key="k" class="flex min-h-7 items-center gap-3"><dt class="w-14 shrink-0 text-muted-foreground">{{ k }}</dt><dd class="truncate">{{ v }}</dd></div></dl>
      <section class="border-b pb-1" data-name="Waits for">
        <Head title="Waits for" as="h3" :count="task.waitsFor.length" />
        <RouterLink v-for="b in task.waitsFor" :key="b.taskId" :to="`/projects/${answer.project.id}/${b.threadId}`" class="tap flex min-h-10 flex-wrap items-center gap-x-3 border-t border-border/60 px-4 text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
          <span class="flex-1 truncate font-medium">{{ b.title }}</span><StatusLabel :status="statusOf[b.state]" class="w-28" /><ArrowRightIcon class="size-3.5 text-muted-foreground" />
        </RouterLink>
      </section>
      <section class="pb-3" data-name="Task">
        <Head title="What it will do" as="h3" />
        <p class="whitespace-pre-wrap border-t border-border/60 px-4 pt-2.5 text-sm leading-5 [overflow-wrap:anywhere]">{{ task.instructions }}</p>
      </section>
      <div v-if="answer.posts.length" class="space-y-4 border-t px-4 py-4"><YouMessage v-for="p in answer.posts" :key="p.id" :post="p" in-thread /></div>
    </Conversation>
  </div>
</template>
