<script setup lang="ts">
import type { Permission, ToolGroup, ToolRule } from '../state'
import { ChevronDownIcon } from '@lucide/vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { plugin } from '../state'
import { lookOfPermission, permissions } from './permissions'

/** Every tool of an agent with its scope and its permission. `still` only shows them. */
defineProps<{ groups: ToolGroup[], still?: boolean }>()
const emit = defineEmits<{ set: [rule: ToolRule, to: Permission] }>()
</script>

<template>
  <div>
    <template v-for="g in groups" :key="g.name">
      <p class="flex h-6 items-center bg-inset px-4 text-muted-foreground text-xs max-md:h-11" :data-has="g.plugin"><RouterLink v-if="g.plugin" :to="`/plugins/${g.plugin}`" class="tap flex items-center gap-2 rounded-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{{ g.name }}<span class="data">{{ plugin(g.plugin)?.version }}</span></RouterLink><span v-else>{{ g.name }}</span></p>
      <ul class="data"><li v-for="t in g.tools" :key="t.tool" class="flex min-h-7 items-center justify-between gap-3 px-4 max-md:min-h-11">
        <span :class="['w-24 shrink-0', t.permission === 'deny' && 'text-muted-foreground']">{{ t.tool }}</span><span class="flex-1 truncate text-muted-foreground" :title="t.scope">{{ t.scope }}</span>
        <span v-if="still" class="flex w-15 shrink-0 items-center gap-1.5 font-sans text-[13px]"><component :is="lookOfPermission(t.permission).icon" :class="['size-3.5', lookOfPermission(t.permission).tint]" />{{ lookOfPermission(t.permission).word }}</span>
        <DropdownMenu v-else>
          <DropdownMenuTrigger :data-tool="t.tool" :aria-label="`${t.tool}: ${lookOfPermission(t.permission).word}. Change`" class="tap -mr-1.5 flex h-6 w-20 shrink-0 items-center gap-1.5 rounded-sm px-1.5 font-sans text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"><component :is="lookOfPermission(t.permission).icon" :class="['size-3.5', lookOfPermission(t.permission).tint]" /><span class="flex-1 text-left">{{ lookOfPermission(t.permission).word }}</span><ChevronDownIcon class="size-3 text-muted-foreground" /></DropdownMenuTrigger>
          <DropdownMenuContent align="end" class="w-60"><DropdownMenuItem v-for="p in permissions" :key="p.id" :data-permission="p.id" @select="emit('set', t, p.id)"><component :is="p.icon" :class="p.tint" /><span class="w-10">{{ p.word }}</span><span class="text-muted-foreground text-xs">{{ p.says }}</span></DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>
      </li></ul>
    </template>
  </div>
</template>
