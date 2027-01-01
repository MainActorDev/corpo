<script setup lang="ts">
import type { ProjectAnswer, ProjectsAnswer } from '../../../server/src/api-types.ts'
import { PanelLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { announce } from '../state/announce'
import { statusOf, wordOf } from '../state/format'
import { useAnswer } from '../state/live'
import Loading from '../parts/Loading.vue'
import NotFound from '../parts/NotFound.vue'
import RoleMark from '../parts/RoleMark.vue'
import { words } from '../parts/states'
import PageBar from '../shell/PageBar.vue'
import { atLeast, phone } from '../size'
import ProjectBar from './project/ProjectBar.vue'
import ProjectFeed from './project/ProjectFeed.vue'
import ProjectSidebar from './project/ProjectSidebar.vue'
import ThreadPanel from './project/ThreadPanel.vue'

const props = defineProps<{ project?: string, thread?: string }>()
const route = useRoute()
const router = useRouter()
const roomForSidebar = atLeast(1024)
const roomForPanel = atLeast(1200)
const menu = ref(false)

const all = useAnswer<ProjectsAnswer>('/api/projects')
/** /projects is a list on a phone. With more room it opens the first project. */
const id = computed(() => props.project ?? all.data?.projects[0]?.id)
watch([() => props.project, id, phone], () => {
  if (!props.project && id.value && !phone.value)
    void router.replace(`/projects/${id.value}`)
}, { immediate: true })
const answer = useAnswer<ProjectAnswer>(() => id.value && `/api/projects/${encodeURIComponent(id.value)}`)
const about = computed(() => answer.data)
const missing = computed(() => answer.problem?.code === 'not_found' || answer.problem?.code === 'bad_input')
const members = computed(() => [...new Map((about.value?.threads ?? []).flatMap(t => t.task ? [[t.task.agent.id, t.task.agent]] as const : [])).values()])
const file = computed(() => typeof route.query.file === 'string' ? route.query.file : undefined)
useTitle(() => props.thread ? document.title : `${props.project ? about.value?.project.name ?? 'Project' : 'Projects'} - Corpo`)

watch(() => route.fullPath, () => menu.value = false)
// The way back: the entry that opened the thread.
watch(() => props.thread, async (now, before) => {
  if (now || !before)
    return
  await nextTick()
  document.querySelector<HTMLElement>(`[data-thread="${CSS.escape(before)}"]`)?.focus({ preventScroll: true })
})
// Only a change of state is said aloud, never a clock.
watch(about, (now, before) => {
  if (!now || now.project.id !== before?.project.id)
    return
  const moved = now.threads.filter(t => t.task && before.threads.some(b => b.id === t.id && b.task?.state !== t.task!.state))
  if (moved.length)
    announce(moved.map(t => `${t.title}: ${wordOf(t.task!) ?? words[statusOf[t.task!.state]]}`).join('. '))
})
</script>

<template>
  <main v-if="!project" class="flex flex-col">
    <PageBar><h1 class="font-semibold text-sm">Projects</h1></PageBar>
    <Loading v-if="!all.data" :problem="all.problem" @retry="all.reload" />
    <ProjectSidebar v-else :projects="all.data.projects" :about="about" class="min-h-0 flex-1 bg-transparent" />
  </main>
  <main v-else class="flex">
    <aside v-if="roomForSidebar" :class="['shrink-0 border-r', thread && roomForPanel ? 'w-58' : 'w-64']"><ProjectSidebar :projects="all.data?.projects ?? []" :about="about" :thread="thread" /></aside>
    <div v-if="!thread || roomForPanel || missing" class="flex flex-1 flex-col">
      <ProjectBar :project="missing ? undefined : project" tab="chat" :name="missing ? 'Project' : about?.project.name ?? ''">
        <Button v-if="!phone && !roomForSidebar" variant="ghost" size="icon-sm" class="-ml-2" aria-label="Show projects and threads" @click="menu = true"><PanelLeftIcon /></Button>
        <template v-if="!thread && members.length" #team><span class="mr-1 hidden shrink-0 gap-1 md:flex" role="img" :aria-label="`Agents in this project: ${members.map(a => a.name).join(', ')}`"><RoleMark v-for="a in members" :key="a.id" :name="a.name" class="size-6" /></span></template>
      </ProjectBar>
      <NotFound v-if="missing" what="There is no such project." to="/projects" back="Open the projects" />
      <Loading v-else-if="!about" :problem="answer.problem" @retry="answer.reload" />
      <ProjectFeed v-else :key="about.project.id" :about="about" :thread="thread" class="min-h-0 flex-1" />
    </div>
    <aside v-if="thread && !missing" data-name="Thread" :class="roomForPanel ? 'w-[clamp(28rem,43.5cqw,44rem)] shrink-0 border-l' : 'flex-1'"><ThreadPanel :key="thread" :project="project" :thread="thread" :file="file" :about="about" :back="!roomForPanel" /></aside>
    <Sheet v-if="!roomForSidebar" v-model:open="menu">
      <SheetContent side="left" class="w-80 max-w-[85vw] gap-0"><SheetTitle class="sr-only">Projects and threads</SheetTitle><SheetDescription class="sr-only">Open a project or a thread</SheetDescription><ProjectSidebar :projects="all.data?.projects ?? []" :about="about" :thread="thread" /></SheetContent>
    </Sheet>
  </main>
</template>
