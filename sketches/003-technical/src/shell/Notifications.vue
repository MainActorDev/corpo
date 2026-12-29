<script setup lang="ts">
import type { Notice } from '../state'
import { BellIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@repo/shadcn-vue/components/ui/popover'
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import RoleMark from '../parts/RoleMark.vue'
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
        <BellIcon /><span v-if="unread" class="absolute top-1 right-1 size-2 rounded-full bg-primary ring-2 ring-background max-md:top-2.5 max-md:right-2.5" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" class="w-96 max-w-[calc(100vw-1rem)] p-0">
      <div class="flex h-10 items-center border-b pr-2 pl-4"><h2 class="flex-1 font-semibold text-sm">Notifications</h2><Button v-if="unread" size="sm" variant="ghost" @click="readNotice()">Mark all read</Button></div>
      <ul class="max-h-96 divide-y divide-border/60 overflow-y-auto">
        <li v-for="n in notices" :key="n.id">
          <button type="button" class="flex w-full items-center gap-3 px-4 py-2 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-13" @click="go(n)">
            <PluginMark v-if="n.plugin" :id="n.plugin" class="size-6" /><RoleMark v-else :agent="threads[n.thread!].agent" class="size-6" />
            <span class="flex-1"><span :class="['block truncate', n.unread && 'font-medium']">{{ n.text }}</span><span class="text-muted-foreground text-xs">{{ n.thread ? agents[threads[n.thread].agent].name : 'Plugins' }}</span></span><span class="data text-muted-foreground">{{ n.time }}</span>
            <span v-if="n.unread" class="size-1.5 shrink-0 rounded-full bg-primary"><span class="sr-only">New</span></span>
          </button>
        </li>
      </ul>
    </PopoverContent>
  </Popover>
</template>
