<script setup lang="ts">
import { ChevronRightIcon, FolderInputIcon, PencilIcon } from '@lucide/vue'

/** No skill yet: what one is, and the two ways to the first. */
const ways = [
  { to: 'new', icon: PencilIcon, name: 'Write your first skill', says: 'Start with a name, one line and a text.' },
  { to: 'import', icon: FolderInputIcon, name: 'Import a skill', says: 'Take a folder or a file from another tool. You read it before it is saved.' },
]
</script>

<template>
  <div class="mx-auto w-full max-w-xl px-4 py-16 max-md:py-8" data-first>
    <h2 tabindex="-1" class="font-semibold text-lg leading-6 tracking-tight outline-none" data-list-title>There are no skills yet</h2>
    <p class="mt-1 text-[13px] text-muted-foreground leading-5">A skill is a text that teaches agents how you want something done, such as how your company sounds. You write it once, and every agent that needs it can use it.</p>
    <ul class="mt-4 divide-y overflow-hidden rounded-md border bg-card">
      <li v-for="w in ways" :key="w.to"><RouterLink :to="`/company/skills/${w.to}`" class="flex min-h-14 items-center gap-3 px-3 py-2 outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"><component :is="w.icon" class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1"><span class="block font-medium text-[13px]">{{ w.name }}</span><span class="block text-muted-foreground text-xs leading-4">{{ w.says }}</span></span><ChevronRightIcon class="size-3.5 shrink-0 text-muted-foreground" /></RouterLink></li>
    </ul>
  </div>
</template>
