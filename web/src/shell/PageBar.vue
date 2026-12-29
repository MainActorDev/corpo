<script setup lang="ts">
import { WifiIcon, WifiOffIcon } from '@lucide/vue'
import { computed } from 'vue'
import { connection } from '../state/live'

const state = computed(() => connection.notice ? 'Reconnecting' : 'Server connected')
</script>

<template>
  <header class="@container flex h-12 shrink-0 items-center gap-1.5 border-b px-4">
    <slot />
    <span class="flex-1" />
    <slot name="actions" />
    <span class="hidden shrink-0 items-center gap-1.5 whitespace-nowrap px-2 text-muted-foreground text-xs md:flex" :title="state" data-connection>
      <WifiOffIcon v-if="connection.notice" class="size-3.5 text-ask" /><WifiIcon v-else class="size-3.5 text-ok" />
      <span class="@max-2xl:sr-only">{{ state }}</span>
    </span>
  </header>
</template>
