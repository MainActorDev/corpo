<script setup lang="ts">
import type { ProjectAnswer } from '../../../../server/src/api-types.ts'
import { ArrowLeftIcon } from '@lucide/vue'
import NotFound from '@web/parts/NotFound.vue'
import { useAnswer } from '@web/state/live'
import ProjectBar from '@web/views/project/ProjectBar.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import Schedules from '../parts/Schedules.vue'
import { scheduleAt, schedulesAt } from '../place'

/** Design A: the third tab of a project, and a page for each schedule. */
const props = defineProps<{ project: string, which?: string }>()
const route = useRoute()
const about = useAnswer<ProjectAnswer>(() => `/api/projects/${encodeURIComponent(props.project)}`)
const missing = computed(() => about.problem?.code === 'not_found')
const edit = computed(() => route.query.edit === '1')
const which = computed(() => props.which ?? 'all')
</script>

<template>
  <main class="flex flex-col" data-name="Schedules">
    <ProjectBar :project="missing ? undefined : project" tab="schedules" :name="missing ? 'Project' : about.data?.project.name ?? ''" />
    <NotFound v-if="missing" what="There is no such project." to="/projects" back="Open the projects" />
    <template v-else>
      <p v-if="which !== 'all'" class="flex min-h-9 shrink-0 items-center border-b px-4 text-[13px]"><RouterLink :to="edit ? scheduleAt(project, which) : schedulesAt(project)" class="tap flex items-center gap-1.5 rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" data-back><ArrowLeftIcon class="size-3.5" />{{ edit ? 'Back to the schedule' : 'All schedules' }}</RouterLink></p>
      <Schedules :project="project" :which="which" :edit="edit" :from="typeof route.query.from === 'string' ? route.query.from : undefined" class="min-h-0 flex-1" />
    </template>
  </main>
</template>
