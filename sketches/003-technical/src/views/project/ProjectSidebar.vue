<script setup lang="ts">
import type { Status, ThreadId } from '../../state'
import { CheckIcon, ChevronDownIcon, FolderIcon, FolderOpenIcon, PlusIcon } from '@lucide/vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { computed, ref } from 'vue'
import RoleMark from '../../parts/RoleMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import { elapsedOf, projects, span, threadList } from '../../state'

defineProps<{ project: string, thread?: ThreadId }>()
const groups: { id: string, label: string, has: Status[] }[] = [
  { id: 'needs', label: 'Needs you', has: ['needs', 'stopped'] },
  { id: 'working', label: 'Working', has: ['working'] },
  { id: 'waiting', label: 'Waiting its turn', has: ['waiting'] },
  { id: 'halted', label: 'Stopped by you', has: ['halted'] },
  { id: 'done', label: 'Done', has: ['done'] },
]
const only = ref('all')
const full = computed(() => groups.map(g => ({ ...g, list: threadList.value.filter(t => g.has.includes(t.status)) })).filter(g => g.list.length))
const shown = computed(() => {
  const picked = full.value.filter(g => only.value === 'all' || g.id === only.value)
  return picked.length ? picked : full.value
})
const label = computed(() => shown.value.length === 1 ? shown.value[0]!.label : 'All')
const row = 'tap flex w-full items-center gap-2 rounded-sm px-2 text-[13px] outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-[3px] focus-visible:ring-ring/50'
</script>

<template>
  <nav class="h-full overflow-y-auto bg-inset px-2 pt-2 pb-6" aria-label="Projects and threads">
    <div class="flex items-center pl-2"><h2 class="flex-1 font-medium text-[13px]">Projects</h2><RouterLink to="/projects/new" class="flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:size-11" aria-label="New project"><PlusIcon class="size-4" /></RouterLink></div>
    <ul class="mt-0.5">
      <li v-for="p in projects" :key="p.id">
        <RouterLink :to="`/projects/${p.id}`" :class="[row, 'h-7.5', project === p.id ? 'bg-foreground/[0.07] font-medium' : 'text-muted-foreground']" :aria-current="project === p.id || undefined">
          <component :is="project === p.id ? FolderOpenIcon : FolderIcon" class="size-3.5 shrink-0" /><span class="truncate">{{ p.name }}</span>
        </RouterLink>
      </li>
    </ul>
    <template v-if="project === 'landing'">
      <div class="mt-3 flex items-center border-t pt-2 pr-0 pl-2">
        <h2 class="flex-1 font-medium text-[13px]">Threads</h2>
        <DropdownMenu>
          <DropdownMenuTrigger class="tap flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground text-xs outline-none hover:bg-foreground/5 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Filter threads by status" data-filter>{{ label }}<ChevronDownIcon class="size-3.5" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-52">
            <DropdownMenuItem @select="only = 'all'"><span class="flex-1">All</span><CheckIcon v-if="only === 'all'" /><span class="w-5 text-right text-muted-foreground text-xs tabular-nums">{{ threadList.length }}</span></DropdownMenuItem>
            <DropdownMenuItem v-for="g in full" :key="g.id" @select="only = g.id"><span class="flex-1">{{ g.label }}</span><CheckIcon v-if="only === g.id" /><span class="w-5 text-right text-muted-foreground text-xs tabular-nums">{{ g.list.length }}</span></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <section v-for="g in shown" :key="g.id" class="mt-2" :data-group="g.id">
        <p class="flex h-6 items-center gap-2 px-2"><StatusLabel :status="g.has[0]!" /><span class="data text-muted-foreground">{{ g.list.length }}</span></p>
        <ul>
          <li v-for="t in g.list" :key="t.id">
            <RouterLink :to="`/projects/${project}/${t.id}`" :data-row="t.id" :title="t.title" :aria-current="thread === t.id || undefined" :class="[row, 'min-h-7.5 items-start! py-[5px]', thread === t.id ? 'bg-foreground/10 font-medium' : g.id === 'needs' ? 'font-medium' : g.id === 'done' || g.id === 'waiting' ? 'text-muted-foreground' : '']">
              <RoleMark :agent="t.agent" class="mt-px size-4.5" /><span class="line-clamp-2 flex-1 leading-5">{{ t.title }}</span><span v-if="t.status === 'working'" class="data shrink-0 text-muted-foreground">{{ span(elapsedOf(t.id)) }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>
    </template>
  </nav>
</template>
