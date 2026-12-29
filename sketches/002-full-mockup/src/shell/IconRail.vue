<script setup lang="ts">
import { useRoute } from 'vue-router'
import LogoMark from '../docs/LogoMark.vue'
import { company, needsYou, waitingPlugins } from '../state'
import AccountMenu from './AccountMenu.vue'
import { isAt, nav } from './nav'

const route = useRoute()
const count = (label: string) => label === 'Home' ? needsYou.value.length : label === 'Plugins' ? waitingPlugins.value.length : 0
</script>

<template>
  <nav class="flex w-19 shrink-0 flex-col items-center border-r bg-muted/60 pt-3 pb-3" aria-label="Main">
    <RouterLink to="/home" :aria-label="company" class="mb-4 flex size-10 items-center justify-center rounded-lg bg-foreground text-background outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><LogoMark small class="size-5" /></RouterLink>
    <ul class="flex w-full flex-col gap-1 px-1.5">
      <li v-for="n in nav" :key="n.to">
        <RouterLink
          :to="n.to" :aria-current="isAt(route.path, n) ? 'page' : undefined"
          :class="['group/nav flex flex-col items-center gap-1 rounded-lg py-2 text-[0.6875rem] outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', isAt(route.path, n) ? 'bg-background font-medium text-foreground shadow-sm ring-1 ring-border' : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground']"
        >
          <span class="relative"><component :is="n.icon" class="size-5" :stroke-width="isAt(route.path, n) ? 2.25 : 1.75" />
            <span v-if="count(n.label)" class="-top-1.5 -right-3 absolute flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 font-semibold text-[0.625rem] text-primary-foreground tabular-nums">{{ count(n.label) }}<span class="sr-only"> need you</span></span>
          </span>
          {{ n.label }}
        </RouterLink>
      </li>
    </ul>
    <AccountMenu class="mt-auto" />
  </nav>
</template>
