<script setup lang="ts">
import { useRoute } from 'vue-router'
import AccountMenu from './AccountMenu.vue'
import LogoMark from './LogoMark.vue'
import { isAt, more, nav } from './nav'
import PluginsEntry from './PluginsEntry.vue'

defineProps<{ open: number }>()
const emit = defineEmits<{ failed: [] }>()
const route = useRoute()
const here = (n: { to: string }) => isAt(route.path, n)
const look = (on: boolean) => ['group/nav flex flex-col items-center gap-1 rounded-md py-1.5 text-xs outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', on ? 'bg-foreground/10 font-medium text-foreground' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground']
</script>

<template>
  <nav class="flex w-16 shrink-0 flex-col items-center border-r bg-inset pt-2 pb-2" aria-label="Main">
    <RouterLink to="/" aria-label="Corpo, start page" class="mb-3 flex size-8 items-center justify-center rounded-lg bg-foreground text-background outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><LogoMark small class="size-5" /></RouterLink>
    <ul class="flex w-full flex-col gap-0.5 px-1">
      <template v-for="n in [...nav, ...more]" :key="n.to">
        <PluginsEntry v-if="n.to === '/plugins'" :look="look"><component :is="n.icon" class="size-4.5" :stroke-width="here(n) ? 2.25 : 1.75" /><span class="whitespace-nowrap tracking-[-0.02em]">{{ n.label }}</span></PluginsEntry>
        <li v-else><RouterLink :to="n.to" :aria-current="here(n) ? 'page' : undefined" :class="look(here(n))">
          <span class="relative"><component :is="n.icon" class="size-4.5" :stroke-width="here(n) ? 2.25 : 1.75" />
            <span v-if="n.to === '/needs' && open" class="-top-1.5 -right-3 absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-semibold data text-primary-foreground tabular-nums" data-count>{{ open }}<span class="sr-only"> open</span></span>
          </span>
          <span class="whitespace-nowrap tracking-[-0.02em]">{{ n.label }}</span>
        </RouterLink></li>
      </template>
    </ul>
    <div class="mt-auto"><AccountMenu @failed="emit('failed')" /></div>
  </nav>
</template>
