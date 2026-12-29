<script setup lang="ts">
import { ArrowLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import PageBar from '../../shell/PageBar.vue'
import { phone } from '../../size'
import { projectName } from '../../state'

/** The project's name and its three sides: Chat, Board, Files. */
defineProps<{ project: string, tab: 'chat' | 'board' | 'files' }>()
const tabs = [['chat', 'Chat', ''], ['board', 'Board', '/board'], ['files', 'Files', '/files']] as const
</script>

<template>
  <div class="shrink-0" data-name="Project bar">
    <PageBar>
      <Button v-if="phone" variant="ghost" size="icon-sm" class="-ml-2" aria-label="All projects and threads" as-child><RouterLink to="/projects"><ArrowLeftIcon /></RouterLink></Button>
      <slot />
      <h1 class="truncate font-semibold">{{ projectName(project) }}</h1>
      <nav v-if="!phone" class="ml-3 flex shrink-0 rounded-lg bg-muted p-1" aria-label="Project">
        <RouterLink v-for="[id, label, path] in tabs" :key="id" :to="`/projects/${project}${path}`" :aria-current="tab === id ? 'page' : undefined" :class="['flex h-7 items-center rounded-md px-3 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', tab === id ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground hover:text-foreground']">{{ label }}</RouterLink>
      </nav>
      <template #actions><slot name="team" /></template>
    </PageBar>
    <nav v-if="phone" class="flex border-b px-4" aria-label="Project">
      <RouterLink v-for="[id, label, path] in tabs" :key="id" :to="`/projects/${project}${path}`" :aria-current="tab === id ? 'page' : undefined" :class="['-mb-px flex h-11 flex-1 items-center justify-center border-b-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50', tab === id ? 'border-foreground font-medium' : 'border-transparent text-muted-foreground']">{{ label }}</RouterLink>
    </nav>
  </div>
</template>
