<script setup lang="ts">
import type { Problem } from '../state/api'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTimeout } from '@vueuse/core'

/** While the first answer is on its way, and when it did not come. A quick answer never shows the word. */
defineProps<{ problem?: Problem | null }>()
const emit = defineEmits<{ retry: [] }>()
const late = useTimeout(400)
</script>

<template>
  <div class="flex items-center gap-3 px-4 py-4 text-[13px] text-muted-foreground" role="status" data-loading>
    <template v-if="problem"><span>{{ problem.message }}</span><Button size="sm" variant="outline" @click="emit('retry')">Try again</Button></template>
    <template v-else-if="late">Loading</template>
  </div>
</template>
