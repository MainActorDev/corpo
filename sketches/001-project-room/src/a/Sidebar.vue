<script setup lang="ts">
import type { ThreadId } from '../shared/story'
import { FolderIcon } from '@lucide/vue'
import { Badge } from '@repo/shadcn-vue/components/ui/badge'
import { computed } from 'vue'
import StatusLabel from '../shared/StatusLabel.vue'
import { isOpenQuestion, needsYou, projects, threadList, ui } from '../shared/story'
import ThemeButton from '../shared/ThemeButton.vue'

defineProps<{ inSheet?: boolean }>()
const emit = defineEmits<{ thread: [id: ThreadId], project: [id: string] }>()

const groups = computed(() => [
  { label: 'Needs you', count: needsYou.value.length, list: needsYou.value },
  { label: 'Threads', count: 0, list: threadList.filter(t => !isOpenQuestion(t)) },
].filter(g => g.list.length))
const row = 'w-full rounded-md px-3 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50'
</script>

<template>
  <nav class="flex h-full flex-col overflow-y-auto bg-muted/40 p-3" aria-label="Projects and threads">
    <div class="mb-3 flex h-8 shrink-0 items-center justify-between pl-3">
      <span class="font-semibold text-sm">Projects</span>
      <ThemeButton :class="inSheet && 'mr-8'" />
    </div>
    <ul class="space-y-0.5">
      <li v-for="p in projects" :key="p.id">
        <button
          type="button" :class="[row, 'flex h-8 items-center gap-2', ui.project === p.id ? 'bg-accent font-medium' : 'text-muted-foreground']"
          :aria-current="ui.project === p.id || undefined" @click="emit('project', p.id)"
        >
          <FolderIcon class="size-4 shrink-0" /><span class="truncate">{{ p.name }}</span>
        </button>
      </li>
    </ul>
    <template v-if="ui.project === 'landing'">
      <section v-for="g in groups" :key="g.label" class="mt-6" :data-group="g.label">
        <h2 :class="['mb-1 flex items-center gap-2 px-3 text-xs', g.count ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground']">
          {{ g.label }}<Badge v-if="g.count" class="h-4.5 min-w-4.5 px-1 tabular-nums">{{ g.count }}</Badge>
        </h2>
        <ul class="space-y-0.5">
          <li v-for="t in g.list" :key="t.id">
            <button
              type="button" :class="[row, 'block py-1.5', ui.thread === t.id && 'bg-accent']" :data-row="t.id"
              :aria-current="ui.thread === t.id || undefined" @click="emit('thread', t.id)"
            >
              <span :class="['block truncate', g.count ? 'font-medium' : '']">{{ t.title }}</span>
              <StatusLabel ask :thread="t" class="mt-0.5" />
            </button>
          </li>
        </ul>
      </section>
    </template>
  </nav>
</template>
