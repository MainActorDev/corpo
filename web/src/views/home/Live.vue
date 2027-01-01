<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import RoleMark from '../../parts/RoleMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import StepNow from '../../parts/run/StepNow.vue'
import { elapsed, span, statusOf } from '../../state/format'
import { useRouter } from 'vue-router'
import { costWord, readsChat } from './words'
import Card from './Card.vue'
import More from './More.vue'

defineProps<{ d: HomeAnswer }>()
const router = useRouter()
type Run = HomeAnswer['live']['list'][number]
/** A turn of the Coordinator has no thread of its own, so it leads to the chat that it reads. */
const to = (t: Run) => t.routing ? `/projects/${t.project.id}` : `/projects/${t.project.id}/${t.id}`
const part = (t: Run) => Math.min(100, elapsed(t.task) / t.task.limit.ms * 100)
</script>

<template>
  <Card id="live" title="Live runs">
    <template #link><span class="text-muted-foreground text-xs tabular-nums" data-n="live.total">{{ d.live.total > d.live.list.length ? `${d.live.list.length} of ${d.live.total}` : d.live.total }}</span><More v-if="d.live.total > d.live.list.length" to="/company">All agents</More></template>
    <table class="rows">
      <thead><tr><th>Task</th><th class="@max-4xl:hidden">Current step</th><th class="num">Time<span class="@max-md:hidden"> of limit</span></th><th class="num">Cost<span class="@max-md:hidden"> so far</span></th></tr></thead>
      <tbody>
        <tr v-for="t in d.live.list" :key="t.task.id" class="h-13 cursor-pointer" :data-row="`live.${t.id}`" @click="router.push(to(t))">
          <td class="w-full max-w-0 py-1.5! @4xl:w-3/5">
            <RouterLink :to="to(t)" class="open tap flex items-center font-medium" @click.stop><span class="name">{{ t.routing ? readsChat(t.project.name) : t.title }}</span></RouterLink>
            <span class="flex items-center gap-x-3 @max-md:flex-wrap"><span class="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs max-w-1/2 @max-md:max-w-full @4xl:max-w-full"><RoleMark :name="t.task.agent.name" class="size-4" /><span class="truncate">{{ t.task.agent.name }}</span></span><span class="@4xl:hidden"><StepNow v-if="t.currentStep" :step="t.currentStep" bare class="[&_span]:text-xs" /><StatusLabel v-else :status="statusOf[t.task.state]" /></span></span>
          </td>
          <td class="w-2/5 max-w-0 @max-4xl:hidden"><StepNow v-if="t.currentStep" :step="t.currentStep" /><StatusLabel v-else :status="statusOf[t.task.state]" /></td>
          <td class="num"><span class="data"><span class="font-medium" :data-n="`live.${t.id}.time`">{{ span(elapsed(t.task)) }}</span><span class="text-muted-foreground @max-md:block" :data-n="`live.${t.id}.limit`"> of {{ span(t.task.limit.ms) }}</span></span><span class="mt-0.5 ml-auto block h-1 w-24 @max-md:w-14 overflow-hidden rounded-full bg-foreground/12" aria-hidden="true"><span class="block h-full bg-primary" :style="{ width: `${part(t)}%` }" /></span></td>
          <td class="cost num data" :data-n="`live.${t.id}.cost`">{{ costWord({ micros: t.task.used.costMicros, measured: t.task.used.measured }) }}</td>
        </tr>
      </tbody>
    </table>
  </Card>
</template>
