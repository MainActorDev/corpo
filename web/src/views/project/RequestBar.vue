<script setup lang="ts">
import type { RequestInfo, StopRequestAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { computed, ref, watch } from 'vue'
import { ended } from '../../state/format'
import { changed } from '../../state/live'
import { useSending } from '../../state/sending'
import Failed from '../../parts/Failed.vue'
import RoleMark from '../../parts/RoleMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'

/** A request that is not finished: what the owner asked, whether it waits for him, and the way to stop all of it. */
const props = defineProps<{ project: string, request: RequestInfo }>()
const tasks = computed(() => props.request.decisions.flatMap(d => d.tasks))
const open = computed(() => tasks.value.filter(t => !ended(t.state)))
/** Work that no message started has no words of the owner, so the first task stands for it. */
const words = computed(() => props.request.posts[0]?.text ?? tasks.value[0]?.title ?? 'Work in this project')
const count = computed(() => open.value.length + (props.request.turn ? 1 : 0))
const asking = ref(false)
const { busy, problem, send } = useSending(() => `stop-request:${props.request.id}`)
watch(asking, now => { if (now) problem.value = null })

async function stop() {
  const p = `/api/projects/${props.project}`
  const done = await send<StopRequestAnswer>(`/api/requests/${props.request.id}/stop`)
  if (!done)
    return
  asking.value = false
  changed(['/api/projects', '/api/questions', p, `${p}/posts`, `${p}/requests`, `${p}/files`, ...tasks.value.map(t => `/api/threads/${t.threadId}`)], done.asOf)
}
</script>

<template>
  <section class="flex min-h-10 items-center gap-3 rounded-md border bg-card py-1 pr-1.5 pl-3" aria-label="Open request" :data-request="request.state">
    <p class="flex flex-1 gap-1 text-[13px]"><span class="text-muted-foreground max-sm:sr-only">Request:</span><span class="flex-1 truncate" data-request-words>{{ words }}</span></p>
    <StatusLabel :status="request.state === 'waiting' ? 'needs' : 'working'" :word="request.state === 'waiting' ? 'Waits for you' : undefined" />
    <Button size="sm" variant="outline" data-stop-request @click="asking = true"><span>Stop<span class="max-sm:sr-only"> this request</span></span></Button>
    <Dialog v-model:open="asking">
      <DialogContent class="sm:max-w-md">
        <DialogHeader><DialogTitle>Stop this request?</DialogTitle><DialogDescription>{{ count === 1 ? 'This stops at once and cannot go on later.' : 'All of this stops at once and cannot go on later.' }} Files that were saved stay.</DialogDescription></DialogHeader>
        <ul class="max-h-60 divide-y divide-border/60 overflow-y-auto rounded-md border text-[13px]" data-what-stops>
          <li v-for="t in open" :key="t.taskId" class="flex min-h-9 items-center gap-2.5 px-3 py-1"><RoleMark :name="t.agent.name" class="size-4.5" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">{{ t.title }}</span><span class="text-muted-foreground">, {{ t.agent.name }}</span></span></li>
          <li v-if="request.turn" class="flex min-h-9 items-center gap-2.5 px-3 py-1"><RoleMark name="Coordinator" class="size-4.5" /><span class="flex-1">The Coordinator decides nothing more in it</span></li>
        </ul>
        <Failed :problem="problem" :busy="busy" what="The request may still go on." @again="stop" />
        <DialogFooter><DialogClose as-child><Button variant="outline">Let it go on</Button></DialogClose><Button variant="destructive" :disabled="busy" data-yes-stop @click="stop">Stop the request</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
</template>
