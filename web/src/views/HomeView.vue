<script setup lang="ts">
import type { HomeAnswer } from '../../../server/src/api-types.ts'
import { ArrowRightIcon, CheckCircleIcon, FolderKanbanIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import Head from '../parts/Head.vue'
import KeyCard from '../parts/KeyCard.vue'
import Loading from '../parts/Loading.vue'
import NeedsList from '../parts/NeedsList.vue'
import RoleMark from '../parts/RoleMark.vue'
import StepNow from '../parts/run/StepNow.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import PageBar from '../shell/PageBar.vue'
import { elapsed, span, statusOf, when } from '../state/format'
import { useAnswer } from '../state/live'

/** The start page: what needs the owner, who works, and what is finished, over all projects. In a new company first the AI provider and the first project. */
useTitle('Home - Corpo')
const router = useRouter()
const answer = useAnswer<HomeAnswer>('/api/home')
const home = computed(() => answer.data)
const heading = ref<HTMLElement | null>(null)
const title = computed(() => {
  const [asks, paused] = [home.value?.questions.length ?? 0, home.value?.paused.length ?? 0]
  const n = asks + paused
  return n === 0 ? 'Nothing needs you right now' : !paused ? n === 1 ? 'One question for you' : `${n} questions for you` : n === 1 ? 'One thing needs you' : `${n} things need you`
})
</script>

<template>
  <main class="flex flex-col" data-name="Home">
    <PageBar><h1 class="font-semibold text-sm">Home</h1></PageBar>
    <Loading v-if="!home" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else class="flex-1 overflow-y-auto" data-home>
      <KeyCard class="m-4" />
      <section v-if="!home.hasProject" class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-5" data-no-projects>
        <FolderKanbanIcon class="size-8 shrink-0 text-muted-foreground" :stroke-width="1.5" />
        <div class="min-w-56 flex-1"><h2 class="font-semibold text-base">There are no projects yet</h2><p class="mt-0.5 text-[13px] text-muted-foreground">Agents work in projects. Say what should be done at the end, and start in its chat.</p></div>
        <Button as-child class="max-sm:w-full"><RouterLink to="/projects/new">New project</RouterLink></Button>
      </section>

      <section class="border-b" aria-labelledby="needs" data-name="Needs you">
        <h2 id="needs" ref="heading" tabindex="-1" class="flex min-h-11 items-center gap-2 px-4 pt-1 font-semibold text-base outline-none"><CheckCircleIcon v-if="!home.questions.length && !home.paused.length" class="size-4 text-ok" />{{ title }}</h2>
        <NeedsList :answer="home" class="[&>*]:border-t" @reload="answer.reload" @answered="heading?.focus()" />
      </section>

      <section class="border-b" data-name="Live runs">
        <Head title="Live runs" :count="home.live.length" />
        <table v-if="home.live.length" class="rows">
          <thead><tr><th>Agent</th><th class="max-md:hidden">Task</th><th class="max-lg:hidden">Current step</th><th class="num">Time</th><th class="num max-md:hidden">Limit</th><th class="w-10"><span class="sr-only">Open</span></th></tr></thead>
          <tbody>
            <tr v-for="t in home.live" :key="t.id" class="h-14 cursor-pointer" :data-live-run="t.id" @click="router.push(`/projects/${t.project.id}/${t.id}`)">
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
        <Head title="Finished work" :count="home.finished.length" />
        <table v-if="home.finished.length" class="rows">
          <thead><tr><th>Result</th><th class="max-md:hidden">File</th><th class="max-lg:hidden">Project</th><th class="num max-lg:hidden">Lines</th><th class="num">Finished</th></tr></thead>
          <tbody>
            <tr v-for="t in home.finished" :key="t.id" class="h-14" :data-finished="t.id">
              <td class="w-full max-w-0"><RouterLink :to="`/projects/${t.project.id}/${t.id}`" class="open tap flex items-center font-medium"><span class="truncate">{{ t.title }}</span></RouterLink><span class="flex items-center gap-1.5 text-muted-foreground text-xs"><RoleMark :name="t.task.agent.name" class="size-3.5" />{{ t.task.agent.name }}</span></td>
              <td class="data max-md:hidden"><RouterLink v-if="t.file" :to="`/projects/${t.project.id}/${t.id}?file=${t.file.versionId}`" class="open">{{ t.file.path }}</RouterLink></td>
              <td class="max-lg:hidden"><span class="block max-w-60 truncate text-muted-foreground">{{ t.project.name }}</span></td>
              <td class="num data text-muted-foreground max-lg:hidden">{{ t.file?.lines }}</td>
              <td class="num data text-muted-foreground">{{ when(t.task.updatedAt) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="border-t px-4 py-3 text-[13px] text-muted-foreground">Nothing is finished yet. Results of your agents land here.</p>
      </section>
    </div>
  </main>
</template>
