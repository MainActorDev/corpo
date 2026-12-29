<script setup lang="ts">
import { EllipsisIcon, FolderKanbanIcon, HouseIcon, MessageCircleQuestionIcon } from '@lucide/vue'
import { useRoute } from 'vue-router'
import { needsYou } from '../state'

const route = useRoute()
const tabs = [
  { to: '/home', label: 'Home', icon: HouseIcon },
  { to: '/projects', label: 'Projects', icon: FolderKanbanIcon },
  { to: '/needs', label: 'Needs you', icon: MessageCircleQuestionIcon },
  { to: '/more', label: 'More', icon: EllipsisIcon },
]
</script>

<template>
  <nav class="grid shrink-0 grid-cols-4 border-t bg-background pb-[env(safe-area-inset-bottom)]" aria-label="Main">
    <RouterLink
      v-for="t in tabs" :key="t.to" :to="t.to" :aria-current="route.path === t.to ? 'page' : undefined"
      :class="['flex h-15 flex-col items-center justify-center gap-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset', route.path === t.to ? 'font-medium text-foreground' : 'text-muted-foreground']"
    >
      <span class="relative"><component :is="t.icon" class="size-6" :stroke-width="route.path === t.to ? 2.25 : 1.75" />
        <span v-if="t.to === '/needs' && needsYou.length" class="-top-1 -right-2.5 absolute flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 font-semibold text-[0.6875rem] text-primary-foreground tabular-nums">{{ needsYou.length }}</span>
      </span>{{ t.label }}
    </RouterLink>
  </nav>
</template>
