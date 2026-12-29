<script setup lang="ts">
import type { ThreadId } from '../shared/story'
import { MenuIcon } from '@lucide/vue'
import { Badge } from '@repo/shadcn-vue/components/ui/badge'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@repo/shadcn-vue/components/ui/sheet'
import { useMediaQuery } from '@vueuse/core'
import { computed, ref } from 'vue'
import AgentAvatar from '../shared/AgentAvatar.vue'
import ProjectStream from '../shared/ProjectStream.vue'
import { needsYou, openThread, projects, ui } from '../shared/story'
import Sidebar from './Sidebar.vue'
import ThreadPanel from './ThreadPanel.vue'

const roomForSidebar = useMediaQuery('(min-width: 900px)')
const roomForPanel = useMediaQuery('(min-width: 1100px)')
const menu = ref(false)
const project = computed(() => projects.find(p => p.id === ui.project)!)

function goThread(id: ThreadId) {
  menu.value = false
  openThread(id)
}
function goProject(id: string) {
  menu.value = false
  ui.project = id
  openThread(null)
}
</script>

<template>
  <div class="flex h-dvh overflow-hidden">
    <aside v-if="roomForSidebar" class="w-72 shrink-0 border-r">
      <Sidebar @thread="goThread" @project="goProject" />
    </aside>

    <main class="flex flex-1 flex-col">
      <header class="flex h-14 shrink-0 items-center gap-3 border-b px-5">
        <Button v-if="!roomForSidebar" variant="ghost" size="sm" class="-ml-2" :aria-label="`Open projects and threads, ${needsYou.length} need you`" @click="menu = true">
          <MenuIcon />
          <Badge v-if="needsYou.length">{{ needsYou.length }}</Badge>
        </Button>
        <h1 class="flex-1 truncate font-semibold">{{ project.name }}</h1>
        <div v-if="ui.project === 'landing'" class="hidden gap-1 sm:flex" role="img" aria-label="Researcher, Product Manager, Designer">
          <AgentAvatar v-for="a in (['researcher', 'pm', 'designer'] as const)" :key="a" :agent="a" />
        </div>
      </header>
      <ProjectStream class="min-h-0 flex-1" @thread="goThread" @doc="(t, d) => openThread(t, d)" />
    </main>

    <aside v-if="roomForPanel && ui.thread" class="w-[27.5rem] shrink-0 border-l">
      <ThreadPanel />
    </aside>

    <Sheet v-if="!roomForSidebar" v-model:open="menu">
      <SheetContent side="left" class="w-80 max-w-[85vw] gap-0">
        <SheetTitle class="sr-only">Projects and threads</SheetTitle>
        <SheetDescription class="sr-only">Open a project or a thread</SheetDescription>
        <Sidebar in-sheet @thread="goThread" @project="goProject" />
      </SheetContent>
    </Sheet>
    <Sheet v-if="!roomForPanel" :open="!!ui.thread" @update:open="open => !open && openThread(null)">
      <SheetContent side="right" class="w-full gap-0 sm:max-w-lg [&>button]:hidden">
        <SheetTitle class="sr-only">Thread</SheetTitle>
        <SheetDescription class="sr-only">Thread messages and results</SheetDescription>
        <ThreadPanel v-if="ui.thread" />
      </SheetContent>
    </Sheet>
  </div>
</template>
