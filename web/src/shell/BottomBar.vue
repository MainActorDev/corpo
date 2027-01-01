<script setup lang="ts">
import { useRoute } from 'vue-router'
import AccountMenu from './AccountMenu.vue'
import { nav } from './nav'

defineProps<{ open: number }>()
const emit = defineEmits<{ failed: [] }>()
const route = useRoute()
</script>

<template>
  <nav class="grid shrink-0 grid-cols-4 border-t bg-background pb-[env(safe-area-inset-bottom)]" aria-label="Main">
    <RouterLink
      v-for="t in nav" :key="t.to" :to="t.to" :aria-current="route.path === t.to ? 'page' : undefined"
      :class="['flex h-14 flex-col items-center justify-center gap-1 text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset', route.path === t.to ? 'font-medium text-foreground' : 'text-muted-foreground']"
    >
      <span class="relative"><component :is="t.icon" class="size-5" :stroke-width="route.path === t.to ? 2.25 : 1.75" />
        <span v-if="t.to === '/needs' && open" class="-top-1 -right-2.5 absolute flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 font-semibold data text-primary-foreground tabular-nums" data-count>{{ open }}<span class="sr-only"> open</span></span>
      </span>{{ t.label }}
    </RouterLink>
    <AccountMenu tab @failed="emit('failed')" />
  </nav>
</template>
