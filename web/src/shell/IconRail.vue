<script setup lang="ts">
import { useRoute } from 'vue-router'
import AccountMenu from './AccountMenu.vue'
import LogoMark from './LogoMark.vue'
import { isAt, nav } from './nav'

defineProps<{ open: number }>()
const emit = defineEmits<{ failed: [] }>()
const route = useRoute()
</script>

<template>
  <nav class="flex w-16 shrink-0 flex-col items-center border-r bg-inset pt-2 pb-2" aria-label="Main">
    <RouterLink to="/" aria-label="Corpo, start page" class="mb-3 flex size-8 items-center justify-center rounded-lg bg-foreground text-background outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><LogoMark small class="size-5" /></RouterLink>
    <ul class="flex w-full flex-col gap-0.5 px-1">
      <li v-for="n in nav" :key="n.to">
        <RouterLink
          :to="n.to" :aria-current="isAt(route.path, n) ? 'page' : undefined"
          :class="['group/nav flex flex-col items-center gap-1 rounded-md py-1.5 text-xs outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', isAt(route.path, n) ? 'bg-foreground/10 font-medium text-foreground' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground']"
        >
          <span class="relative"><component :is="n.icon" class="size-4.5" :stroke-width="isAt(route.path, n) ? 2.25 : 1.75" />
            <span v-if="n.to === '/needs' && open" class="-top-1.5 -right-3 absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-semibold data text-primary-foreground tabular-nums" data-count>{{ open }}<span class="sr-only"> open</span></span>
          </span>
          <span class="whitespace-nowrap tracking-[-0.02em]">{{ n.label }}</span>
        </RouterLink>
      </li>
    </ul>
    <div class="mt-auto"><AccountMenu @failed="emit('failed')" /></div>
  </nav>
</template>
