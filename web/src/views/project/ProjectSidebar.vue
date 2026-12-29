<script setup lang="ts">
import type { ProjectAnswer, ProjectLine, TaskState } from '../../../../server/src/api-types.ts'
import { CheckIcon, ChevronDownIcon, FolderIcon, FolderOpenIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { computed, ref } from 'vue'
import { elapsed, span, statusOf } from '../../state/format'
import RoleMark from '../../parts/RoleMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import { words } from '../../parts/states'

const props = defineProps<{ projects: ProjectLine[], about: ProjectAnswer | null, thread?: string }>()
const order: TaskState[] = ['needs_you', 'working', 'queued', 'waiting', 'stopped', 'done']
const only = ref<TaskState | 'all'>('all')
const project = computed(() => props.about?.project.id)
const threads = computed(() => (props.about?.threads ?? []).flatMap(t => t.task ? [{ ...t, task: t.task }] : []))
const full = computed(() => order.map(id => ({ id, label: words[statusOf[id]], list: threads.value.filter(t => t.task.state === id) })).filter(g => g.list.length))
const shown = computed(() => {
  const picked = full.value.filter(g => only.value === 'all' || g.id === only.value)
  return picked.length ? picked : full.value
})
const label = computed(() => full.value.find(g => g.id === only.value)?.label ?? 'All')
const row = 'tap flex w-full items-center gap-2 rounded-sm px-2 text-[13px] outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring/50'
</script>

<template>
  <nav class="h-full overflow-y-auto bg-inset px-2 pt-2 pb-6" aria-label="Projects and threads">
    <div class="flex h-8 items-center pl-2 max-md:h-11"><h2 class="flex-1 font-medium text-[13px]">Projects</h2><RouterLink to="/projects/new" class="flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:size-11" aria-label="New project"><PlusIcon class="size-4" /></RouterLink></div>
    <ul class="mt-0.5">
      <li v-for="p in projects" :key="p.id">
        <RouterLink :to="`/projects/${p.id}`" :class="[row, 'h-7.5', project === p.id ? 'bg-foreground/[0.07] font-medium' : 'text-muted-foreground']" :aria-current="project === p.id || undefined">
          <component :is="project === p.id ? FolderOpenIcon : FolderIcon" class="size-3.5 shrink-0" /><span class="truncate">{{ p.name }}</span>
        </RouterLink>
      </li>
    </ul>
    <div v-if="!projects.length" class="px-2 text-[13px] text-muted-foreground" data-no-projects><p>There are no projects yet.</p><Button variant="outline" class="mt-3 bg-background text-foreground" as-child><RouterLink to="/projects/new">New project</RouterLink></Button></div>
    <template v-if="threads.length">
      <div class="mt-3 flex items-center border-t pt-2 pr-0 pl-2">
        <h2 class="flex-1 font-medium text-[13px]">Threads</h2>
        <DropdownMenu>
          <DropdownMenuTrigger class="tap flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground text-xs outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Filter threads by status" data-filter>{{ label }}<ChevronDownIcon class="size-3.5" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-52">
            <DropdownMenuItem @select="only = 'all'"><span class="flex-1">All</span><CheckIcon v-if="label === 'All'" /><span class="w-5 text-right text-muted-foreground text-xs tabular-nums">{{ threads.length }}</span></DropdownMenuItem>
            <DropdownMenuItem v-for="g in full" :key="g.id" @select="only = g.id"><span class="flex-1">{{ g.label }}</span><CheckIcon v-if="only === g.id" /><span class="w-5 text-right text-muted-foreground text-xs tabular-nums">{{ g.list.length }}</span></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <section v-for="g in shown" :key="g.id" class="mt-2" :data-group="g.id">
        <p class="flex h-6 items-center gap-2 px-2"><StatusLabel :status="statusOf[g.id]" /><span class="data text-muted-foreground">{{ g.list.length }}</span></p>
        <ul>
          <li v-for="t in g.list" :key="t.id">
            <RouterLink :to="`/projects/${project}/${t.id}`" :data-row="t.id" :title="t.title" :aria-current="thread === t.id || undefined" :class="[row, 'min-h-7.5 items-start! py-[5px]', thread === t.id ? 'bg-foreground/10 font-medium' : g.id === 'needs_you' ? 'font-medium' : g.id === 'done' || g.id === 'waiting' ? 'text-muted-foreground' : '']">
              <RoleMark :name="t.task.agent.name" class="mt-px size-4.5" /><span class="line-clamp-2 flex-1 leading-5">{{ t.title }}</span><span v-if="t.task.state === 'working'" class="data shrink-0 text-muted-foreground">{{ span(elapsed(t.task)) }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </template>
  </nav>
</template>
