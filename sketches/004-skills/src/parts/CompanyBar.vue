<script setup lang="ts">
import PageBar from '@web/shell/PageBar.vue'
import { phone } from '@web/size'
import { useRoute } from 'vue-router'
import { computed } from 'vue'
import { design } from '../place'
import { skills } from '../skills'

/** Company and its two sides, built like the bar of a project. Design B has no tabs here. */
defineProps<{ tab: 'agents' | 'skills' }>()
const route = useRoute()
const tabs = computed(() => design.value === 'a' ? [['agents', 'Agents', '/company'], ['skills', 'Skills', '/company/skills']] as const : [])
const here = (path: string) => path === '/company' ? route.path === path : route.path.startsWith(path)
</script>

<template>
  <div class="shrink-0" data-name="Company bar">
    <PageBar>
      <h1 class="truncate font-semibold text-sm">Company</h1>
      <nav v-if="!phone && tabs.length" class="ml-2 flex shrink-0 gap-0.5" aria-label="Company">
        <RouterLink v-for="[id, label, path] in tabs" :key="id" :to="path" :aria-current="here(path) ? 'page' : undefined" :class="['flex h-7 items-center gap-1.5 rounded-sm px-2 text-[13px] outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', tab === id ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground']">{{ label }}<span v-if="id === 'skills'" class="data text-muted-foreground">{{ skills.length }}</span></RouterLink>
      </nav>
      <template #actions><slot /></template>
    </PageBar>
    <nav v-if="phone && tabs.length" class="flex border-b px-4" aria-label="Company">
      <RouterLink v-for="[id, label, path] in tabs" :key="id" :to="path" :aria-current="here(path) ? 'page' : undefined" :class="['-mb-px flex h-11 flex-1 items-center justify-center border-b-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset', tab === id ? 'border-foreground font-medium' : 'border-transparent text-muted-foreground']">{{ label }}</RouterLink>
    </nav>
  </div>
</template>
