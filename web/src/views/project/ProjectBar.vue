<script setup lang="ts">
import { ArrowLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import PageBar from '../../shell/PageBar.vue'
import { phone } from '../../size'

/** The project's name and its sides: Chat, Files and Schedules. */
defineProps<{ name: string, project?: string, tab?: 'chat' | 'files' | 'schedules' }>()
const tabs = [['chat', 'Chat', ''], ['files', 'Files', '/files'], ['schedules', 'Schedules', '/schedules']] as const
</script>

<template>
  <div class="shrink-0" data-name="Project bar">
    <PageBar>
      <Button v-if="phone" variant="ghost" size="icon-sm" class="-ml-2" as-child><RouterLink to="/projects" aria-label="All projects and threads"><ArrowLeftIcon /></RouterLink></Button>
      <slot />
      <h1 class="truncate font-semibold text-sm">{{ name }}</h1>
      <nav v-if="!phone && project" class="ml-2 flex shrink-0 gap-0.5" aria-label="Project">
        <RouterLink v-for="[id, label, path] in tabs" :key="id" :to="`/projects/${project}${path}`" :aria-current="tab === id ? 'page' : undefined" :class="['flex h-7 items-center rounded-sm px-2 text-[13px] outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', tab === id ? 'bg-accent font-medium' : 'text-muted-foreground hover:text-foreground']">{{ label }}</RouterLink>
      </nav>
      <template #actions><slot name="team" /></template>
    </PageBar>
    <nav v-if="phone && project" class="flex border-b px-4" aria-label="Project">
      <RouterLink v-for="[id, label, path] in tabs" :key="id" :to="`/projects/${project}${path}`" :aria-current="tab === id ? 'page' : undefined" :class="['-mb-px flex h-11 flex-1 items-center justify-center border-b-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset', tab === id ? 'border-foreground font-medium' : 'border-transparent text-muted-foreground']">{{ label }}</RouterLink>
    </nav>
  </div>
</template>
