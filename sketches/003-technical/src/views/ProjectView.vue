<script setup lang="ts">
import type { DocId, ThreadId } from '../state'
import { PanelLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import RoleMark from '../parts/RoleMark.vue'
import PageBar from '../shell/PageBar.vue'
import { atLeast, phone } from '../size'
import { docs, projects, team, threads } from '../state'
import ProjectBar from './project/ProjectBar.vue'
import ProjectFeed from './project/ProjectFeed.vue'
import ProjectSidebar from './project/ProjectSidebar.vue'
import ThreadPanel from './project/ThreadPanel.vue'

const props = defineProps<{ project: string, thread?: string }>()
const route = useRoute()
const roomForSidebar = atLeast(1024)
const roomForPanel = atLeast(1200)
const menu = ref(false)
const members = computed(() => projects.find(p => p.id === props.project)?.agents ?? team.slice(0, 5))
const listOnly = computed(() => phone.value && !!route.meta.list)
const open = computed(() => props.thread && props.thread in threads ? props.thread as ThreadId : undefined)
const doc = computed(() => String(route.query.doc ?? '') in docs ? route.query.doc as DocId : undefined)
watch(() => route.fullPath, () => menu.value = false)
</script>

<template>
  <main v-if="listOnly" class="flex flex-col">
    <PageBar><h1 class="font-semibold text-sm">Projects</h1></PageBar>
    <ProjectSidebar project="landing" class="min-h-0 flex-1 bg-transparent" />
  </main>
  <main v-else class="flex">
    <aside v-if="roomForSidebar" data-name="Projects and threads" :class="['shrink-0 border-r', open && roomForPanel ? 'w-58' : 'w-64']"><ProjectSidebar :project="project" :thread="open" /></aside>
    <div v-if="!open || roomForPanel" class="flex flex-1 flex-col">
      <ProjectBar :project="project" tab="chat">
        <Button v-if="!phone && !roomForSidebar" variant="ghost" size="icon-sm" class="-ml-2" aria-label="Show projects and threads" @click="menu = true"><PanelLeftIcon /></Button>
        <template v-if="!open && members.length" #team><span class="mr-1 hidden gap-1 md:flex" role="img" :aria-label="`${members.length} agents in this project`"><RoleMark v-for="a in members" :key="a" :agent="a" class="size-6" /></span></template>
      </ProjectBar>
      <ProjectFeed :key="project" :project="project" :thread="open" class="min-h-0 flex-1" />
    </div>
    <aside v-if="open" data-name="Thread" :class="roomForPanel ? 'w-[clamp(28rem,43.5cqw,44rem)] shrink-0 border-l' : 'flex-1'"><ThreadPanel :project="project" :thread="open" :doc="doc" :back="!roomForPanel" /></aside>
    <Sheet v-if="!roomForSidebar" v-model:open="menu">
      <SheetContent side="left" class="w-80 max-w-[85vw] gap-0"><SheetTitle class="sr-only">Projects and threads</SheetTitle><SheetDescription class="sr-only">Open a project or a thread</SheetDescription><ProjectSidebar :project="project" :thread="open" /></SheetContent>
    </Sheet>
  </main>
</template>
