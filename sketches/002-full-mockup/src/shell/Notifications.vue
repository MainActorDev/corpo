<script setup lang="ts">
import type { Notice } from '../state'
import { BellIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@repo/shadcn-vue/components/ui/popover'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import AgentPortrait from '../parts/AgentPortrait.vue'
import PluginMark from '../parts/PluginMark.vue'
import { agents, notices, readNotice, threads, unread } from '../state'

const open = ref(false)
const router = useRouter()
function go(n: Notice) {
  n.unread = false
  open.value = false
  router.push(n.to ?? `/projects/landing/${n.thread}`)
}
</script>

<template>
  <Popover v-model:open="open">
    <PopoverTrigger as-child>
      <Button variant="ghost" size="icon-sm" class="relative" :aria-label="`Notifications, ${unread} new`">
        <BellIcon /><span v-if="unread" class="absolute top-1.5 right-1.5 size-2 rounded-full bg-foreground ring-2 ring-background max-md:top-2.5 max-md:right-2.5" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" class="w-96 max-w-[calc(100vw-1rem)] p-0">
      <div class="flex h-12 items-center border-b pr-2 pl-4"><h2 class="flex-1 font-semibold text-sm">Notifications</h2><Button v-if="unread" size="sm" variant="ghost" @click="readNotice()">Mark all read</Button></div>
      <ul class="max-h-96 overflow-y-auto p-1.5">
        <li v-for="n in notices" :key="n.id">
          <button type="button" class="flex w-full items-center gap-3 rounded-md px-2.5 py-2.5 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="go(n)">
            <PluginMark v-if="n.plugin" :id="n.plugin" class="size-9" /><AgentPortrait v-else :agent="threads[n.thread!].agent" class="size-9" />
            <span class="flex-1"><span :class="['block truncate', n.unread && 'font-medium']">{{ n.text }}</span><span class="text-muted-foreground text-xs">{{ n.thread ? agents[threads[n.thread].agent].name : 'Plugins' }}, {{ n.time }}</span></span>
            <span v-if="n.unread" class="size-2 shrink-0 rounded-full bg-foreground"><span class="sr-only">New</span></span>
          </button>
        </li>
      </ul>
    </PopoverContent>
  </Popover>
</template>
