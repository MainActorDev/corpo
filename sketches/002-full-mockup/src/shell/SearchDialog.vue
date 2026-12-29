<script setup lang="ts">
import type { DocId, ThreadId } from '../state'
import { FileTextIcon } from '@lucide/vue'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@repo/shadcn-vue/components/ui/command'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { useEventListener } from '@vueuse/core'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AgentPortrait from '../parts/AgentPortrait.vue'
import PluginMark from '../parts/PluginMark.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import { agents, docs, plugins, team, threadList, threads, ui } from '../state'
import { nav } from './nav'

const router = useRouter()
const route = useRoute()
useEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !route.meta.bare) {
    e.preventDefault()
    ui.search = !ui.search
  }
})
const results = computed(() => [
  ...threadList.value.filter(t => t.status === 'done' && t.result).map(t => ({ doc: t.result!, thread: t.id })),
  ...(['direction-a', 'direction-b'] as const).filter(d => threads.design.result !== d).map(doc => ({ doc: doc as DocId, thread: 'design' as ThreadId })),
])
function go(to: string) {
  ui.search = false
  router.push(to)
}
</script>

<template>
  <Dialog v-model:open="ui.search">
    <DialogContent class="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl" :show-close-button="false">
      <DialogTitle class="sr-only">Search</DialogTitle>
      <DialogDescription class="sr-only">Find threads, agents, results and pages</DialogDescription>
      <Command class="[&_[data-slot=command-input-wrapper]]:h-13">
        <CommandInput placeholder="Search threads, agents and results" aria-label="Search" class="text-base" />
        <CommandList class="max-h-[60vh]">
          <CommandEmpty>Nothing found</CommandEmpty>
          <CommandGroup heading="Threads">
            <CommandItem v-for="t in threadList" :key="t.id" :value="`t-${t.id}`" @select="go(`/projects/landing/${t.id}`)">
              <AgentPortrait :agent="t.agent" class="size-6" /><span class="flex-1 truncate">{{ t.title }}</span><StatusLabel :status="t.status" />
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading="Agents">
            <CommandItem v-for="a in team" :key="a" :value="`a-${a}`" @select="go(`/company/${a}`)">
              <AgentPortrait :agent="a" class="size-6" /><span class="flex-1">{{ agents[a].name }}</span><span class="text-muted-foreground text-xs">{{ agents[a].dept }}</span>
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading="Results">
            <CommandItem v-for="r in results" :key="r.doc" :value="`r-${r.doc}`" @select="go(`/projects/landing/${r.thread}?doc=${r.doc}`)">
              <FileTextIcon class="mx-1" /><span class="flex-1">{{ docs[r.doc].title }}</span><span class="text-muted-foreground text-xs">{{ docs[r.doc].meta }}</span>
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading="Plugins">
            <CommandItem v-for="p in plugins" :key="p.id" :value="`g-${p.id}`" @select="go(`/plugins/${p.id}`)"><PluginMark :id="p.id" class="size-6" /><span class="flex-1">{{ p.name }}</span><span class="text-muted-foreground text-xs">{{ p.installed ? 'Installed' : 'Not installed' }}</span></CommandItem>
          </CommandGroup>
          <CommandGroup heading="Pages">
            <CommandItem v-for="n in nav" :key="n.to" :value="`p-${n.to}`" @select="go(n.to)"><component :is="n.icon" class="mx-1" />{{ n.label }}</CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </DialogContent>
  </Dialog>
</template>
