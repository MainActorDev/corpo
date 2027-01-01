<script setup lang="ts">
import type { SchedulesAnswer } from '../../../../server/src/api-types.ts'
import { CalendarClockIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import Head from '@web/parts/Head.vue'
import RoleMark from '@web/parts/RoleMark.vue'
import StatusLabel from '@web/parts/StatusLabel.vue'
import { when } from '@web/state/format'
import { useRouter } from 'vue-router'
import { newScheduleAt, scheduleAt } from '../place'
import { planWord, resultOf } from '../state'

/** The schedules of a project, as a table on a page and as lines in the panel. */
defineProps<{ project: string, answer: SchedulesAnswer }>()
const router = useRouter()
</script>

<template>
  <div class="@container" data-schedule-list>
    <div v-if="!answer.schedules.length" class="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-5" data-no-schedules>
      <CalendarClockIcon class="size-8 shrink-0 text-muted-foreground" :stroke-width="1.5" />
      <div class="min-w-56 flex-1"><h2 tabindex="-1" class="font-semibold text-base outline-none" data-list-title>No schedule yet</h2><p class="mt-0.5 text-[13px] text-muted-foreground">A schedule gives an agent the same task at the same time, without a word from you.</p></div>
      <Button as-child><RouterLink :to="newScheduleAt(project)" data-new><PlusIcon />New schedule</RouterLink></Button>
    </div>
    <template v-else>
      <Head title="Schedules" :count="answer.schedules.length" tabindex="-1" class="outline-none" data-list-title><Button size="sm" variant="outline" as-child><RouterLink :to="newScheduleAt(project)" data-new><PlusIcon class="size-3.5" />New schedule</RouterLink></Button></Head>
      <table class="rows">
        <thead><tr><th>Schedule</th><th class="hidden @4xl:table-cell">Agent</th><th class="hidden @4xl:table-cell">Last run</th><th>Next start</th></tr></thead>
        <tbody>
          <tr v-for="s in answer.schedules" :key="s.id" class="h-14 cursor-pointer" :data-schedule-row="s.id" @click="router.push(scheduleAt(project, s.id))">
            <td class="w-full max-w-0"><RouterLink :to="scheduleAt(project, s.id)" class="open tap flex items-center font-medium" @click.stop><span class="truncate">{{ s.title }}</span></RouterLink><span class="block truncate text-muted-foreground text-xs">{{ planWord(s) }}</span></td>
            <td class="hidden @4xl:table-cell"><span v-if="s.agent" class="flex items-center gap-2"><RoleMark :name="s.agent.name" /><span class="max-w-48 truncate">{{ s.agent.name }}</span></span><span v-else class="text-muted-foreground">Removed</span></td>
            <td class="hidden @4xl:table-cell"><StatusLabel v-if="s.runs[0]" v-bind="resultOf(s.runs[0])" /><span v-else class="text-muted-foreground">Not yet</span></td>
            <td><span v-if="s.nextAt" class="data">{{ when(s.nextAt) }}</span><StatusLabel v-else-if="s.paused" status="halted" word="Paused" /><span v-else class="text-muted-foreground">Off</span></td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>
</template>
