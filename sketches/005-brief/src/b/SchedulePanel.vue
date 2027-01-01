<script setup lang="ts">
import { ArrowLeftIcon, XIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import Schedules from '../parts/Schedules.vue'
import { scheduleAt, schedulesAt } from '../place'

/** Design B: the schedules stand beside the chat of the project, in the place where a thread opens too. */
const props = defineProps<{ project: string, which: string, alone?: boolean }>()
const route = useRoute()
const edit = computed(() => route.query.edit === '1')
const back = computed(() => edit.value ? { to: scheduleAt(props.project, props.which), name: 'Back to the schedule' } : props.which !== 'all' ? { to: schedulesAt(props.project), name: 'Back to all schedules' } : null)
const title = computed(() => props.which === 'new' ? 'New schedule' : edit.value ? 'Change the schedule' : props.which === 'all' ? 'Schedules' : 'Schedule')
</script>

<template>
  <section class="flex h-full flex-col" aria-label="Schedules" data-schedule-panel>
    <header class="flex min-h-12 shrink-0 items-center gap-2.5 border-b py-1.5 pr-2 pl-4 max-md:pl-3">
      <Button v-if="back" variant="ghost" size="icon-sm" class="-ml-2" as-child><RouterLink :to="back.to" :aria-label="back.name" data-back><ArrowLeftIcon /></RouterLink></Button>
      <h2 class="flex-1 font-semibold text-sm">{{ title }}</h2>
      <Button variant="ghost" size="icon-sm" as-child><RouterLink :to="`/projects/${project}`" :aria-label="alone ? 'Back to the chat' : 'Close the schedules'" data-close><XIcon /></RouterLink></Button>
    </header>
    <Schedules :project="project" :which="which" :edit="edit" :from="typeof route.query.from === 'string' ? route.query.from : undefined" class="min-h-0 flex-1" />
  </section>
</template>
