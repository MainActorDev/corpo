<script setup lang="ts">
import type { StopAnswer, TaskInfo } from '../../../../server/src/api-types.ts'
import { AlertCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { ref } from 'vue'
import { changed } from '../../state/live'
import { useSending } from '../../state/sending'

/** Stops a task for good, after one more question. */
const props = defineProps<{ task: TaskInfo }>()
const open = ref(false)
const { busy, problem, send } = useSending(() => `stop:${props.task.id}`)

async function stop() {
  const answer = await send<StopAnswer>(`/api/tasks/${props.task.id}/stop`)
  if (!answer)
    return
  open.value = false
  changed(['/api/projects', '/api/questions', `/api/threads/${props.task.threadId}`], answer.asOf)
}
</script>

<template>
  <Button size="sm" variant="outline" class="max-md:ml-auto" @click="open = true">Stop</Button>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader><DialogTitle>Stop this task?</DialogTitle><DialogDescription>"{{ task.title }}" stops at once and cannot go on later. Files it saved stay, but tasks that wait for them will not get them.</DialogDescription></DialogHeader>
      <p v-if="problem" role="alert" class="flex items-center gap-1.5 text-[13px] text-bad"><AlertCircleIcon class="size-3.5 shrink-0" />{{ problem.message }} The task may still run.</p>
      <DialogFooter><DialogClose as-child><Button variant="outline">Keep it running</Button></DialogClose><Button variant="destructive" :disabled="busy" @click="stop">{{ problem ? 'Try again' : 'Stop the task' }}</Button></DialogFooter>
    </DialogContent>
  </Dialog>
</template>
