<script setup lang="ts">
import { CheckCircleIcon, CircleDashedIcon } from '@lucide/vue'

import { IDLE } from '../layout'

/** Everything that is empty, in one line. No card is ever shown for nothing. */
defineProps<{ says: string[] }>()
</script>

<template>
  <p class="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border bg-card px-4 py-2.5 text-[13px]" tabindex="-1" data-card="quiet"><span v-for="s in says" :key="s" class="flex items-center gap-2"><CircleDashedIcon v-if="s === IDLE" class="size-4 shrink-0 text-muted-foreground" /><CheckCircleIcon v-else class="size-4 shrink-0 text-ok" />{{ s }}</span></p>
</template>
