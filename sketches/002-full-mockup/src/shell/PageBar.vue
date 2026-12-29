<script setup lang="ts">
import { SearchIcon, WifiIcon, WifiOffIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Kbd } from '@repo/shadcn-vue/components/ui/kbd'
import { computed } from 'vue'
import { ui } from '../state'
import Notifications from './Notifications.vue'

const state = computed(() => ui.online ? 'Server connected' : 'Reconnecting')
const mac = navigator.platform.startsWith('Mac')
</script>

<template>
  <header class="@container flex h-14 shrink-0 items-center gap-2 border-b px-4 md:px-5">
    <slot />
    <span class="flex-1" />
    <slot name="actions" />
    <span class="hidden shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-muted-foreground text-xs md:flex" :title="state" data-connection>
      <WifiIcon v-if="ui.online" class="size-3.5 text-green-600 dark:text-green-400" /><WifiOffIcon v-else class="size-3.5 text-yellow-600 dark:text-yellow-400" />
      <span class="@max-2xl:sr-only">{{ state }}</span>
    </span>
    <Button variant="outline" size="sm" class="hidden w-44 justify-start text-muted-foreground shadow-none @4xl:flex" @click="ui.search = true"><SearchIcon />Search<Kbd class="ml-auto">{{ mac ? '⌘' : 'Ctrl' }} K</Kbd></Button>
    <Button variant="ghost" size="icon-sm" class="@4xl:hidden" aria-label="Search" @click="ui.search = true"><SearchIcon /></Button>
    <Notifications />
  </header>
</template>
