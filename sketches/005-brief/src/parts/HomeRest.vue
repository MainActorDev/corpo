<script setup lang="ts">
import type { QuestionsAnswer } from '../../../../server/src/api-types.ts'
import type { Paused } from '../state'
import { ArrowRightIcon, CheckCircleIcon } from '@lucide/vue'
import Head from '@web/parts/Head.vue'
import QuestionCard from '@web/parts/QuestionCard.vue'
import RoleMark from '@web/parts/RoleMark.vue'
import StepNow from '@web/parts/run/StepNow.vue'
import StatusLabel from '@web/parts/StatusLabel.vue'
import { elapsed, span, statusOf, when } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useWork } from '../state'
import PausedCard from './PausedCard.vue'

/** Home below the brief, the same in both designs: Needs you, live runs, finished work. Drawn like the approved Home. */
const props = defineProps<{ paused: Paused[] }>()
const router = useRouter()
const questions = useAnswer<QuestionsAnswer>('/api/questions')
const open = computed(() => questions.data?.questions ?? [])
const n = computed(() => open.value.length + props.paused.length)
const title = computed(() => n.value === 0 ? 'Nothing needs you right now' : !props.paused.length ? n.value === 1 ? 'One question for you' : `${n.value} questions for you` : n.value === 1 ? 'One thing needs you' : `${n.value} things need you`)
const { live, finished, ready } = useWork()
</script>

<template>
  <div>
    <section class="border-b" aria-labelledby="needs" data-name="Needs you">
      <h2 id="needs" class="flex min-h-11 items-center gap-2 px-4 pt-1 font-semibold text-base"><CheckCircleIcon v-if="!n" class="size-4 text-ok" />{{ title }}</h2>
      <div v-if="n" class="divide-y border-t"><PausedCard v-for="p in paused" :key="p.schedule.id" :paused="p" /><QuestionCard v-for="q in open" :key="q.id" :question="q" @late="questions.reload" /></div>
    </section>

    <template v-if="ready">
      <section class="border-b" data-name="Live runs">
        <Head title="Live runs" :count="live.length" />
        <table v-if="live.length" class="rows">
          <thead><tr><th>Agent</th><th class="max-md:hidden">Task</th><th class="max-lg:hidden">Current step</th><th class="num">Time</th><th class="num max-md:hidden">Limit</th><th class="w-10"><span class="sr-only">Open</span></th></tr></thead>
          <tbody>
            <tr v-for="t in live" :key="t.id" class="h-14 cursor-pointer" :data-live-run="t.id" @click="router.push(`/projects/${t.project.id}/${t.id}`)">
              <td class="max-md:w-full max-md:max-w-0"><span class="flex items-center gap-2.5"><RoleMark :name="t.task.agent.name" /><span class="flex-1"><span class="block max-w-60 truncate">{{ t.task.agent.name }}</span><RouterLink :to="`/projects/${t.project.id}/${t.id}`" class="open tap flex items-center text-xs md:hidden" @click.stop><span class="truncate">{{ t.title }}</span></RouterLink></span></span></td>
              <td class="max-md:hidden"><RouterLink :to="`/projects/${t.project.id}/${t.id}`" class="open block max-w-80 truncate font-medium" @click.stop>{{ t.title }}</RouterLink><StatusLabel :status="statusOf[t.task.state]" class="flex" /></td>
              <td class="w-full max-w-0 max-lg:hidden"><StepNow v-if="t.currentStep" :step="t.currentStep" /></td>
              <td class="num data font-medium">{{ span(elapsed(t.task)) }}</td>
              <td class="num data text-muted-foreground max-md:hidden">{{ span(t.task.limit.ms) }}</td>
              <td><ArrowRightIcon class="size-3.5 text-muted-foreground" /></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="border-t px-4 py-3 text-[13px] text-muted-foreground">Nobody is working. New work starts in a project chat.</p>
      </section>

      <section data-name="Finished">
        <Head title="Finished work" :count="finished.length" />
        <table v-if="finished.length" class="rows">
          <thead><tr><th>Result</th><th class="max-md:hidden">File</th><th class="max-lg:hidden">Project</th><th class="num max-lg:hidden">Lines</th><th class="num">Finished</th></tr></thead>
          <tbody>
            <tr v-for="t in finished" :key="t.id" class="h-14" :data-finished="t.id">
              <td class="w-full max-w-0"><RouterLink :to="`/projects/${t.project.id}/${t.id}`" class="open tap flex items-center font-medium"><span class="truncate">{{ t.title }}</span></RouterLink><span class="flex items-center gap-1.5 text-muted-foreground text-xs"><RoleMark :name="t.task.agent.name" class="size-3.5" />{{ t.task.agent.name }}</span></td>
              <td class="data max-md:hidden"><RouterLink v-if="t.files[0]" :to="`/projects/${t.project.id}/${t.id}?file=${t.files[0].versionId}`" class="open">{{ t.files[0].path }}</RouterLink></td>
              <td class="max-lg:hidden"><span class="block max-w-60 truncate text-muted-foreground">{{ t.project.name }}</span></td>
              <td class="num data text-muted-foreground max-lg:hidden">{{ t.files[0]?.lines }}</td>
              <td class="num data text-muted-foreground">{{ when(t.task.updatedAt) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="border-t px-4 py-3 text-[13px] text-muted-foreground">Nothing is finished yet. Results of your agents land here.</p>
      </section>
    </template>
  </div>
</template>
