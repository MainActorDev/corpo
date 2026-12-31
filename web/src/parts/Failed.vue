<script setup lang="ts">
import type { Problem } from '../state/api'
import { AlertCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'

/** Something the owner did that did not work, with the way to do it again. */
defineProps<{ problem: Problem | null, what?: string, busy?: boolean }>()
const emit = defineEmits<{ again: [] }>()
</script>

<template>
  <p v-if="problem" role="alert" class="flex items-center gap-1.5 text-[13px] text-bad"><AlertCircleIcon class="size-3.5 shrink-0" /><span class="flex-1 [overflow-wrap:anywhere]">{{ what ? `${what} ` : '' }}{{ problem.message }}</span><Button size="sm" variant="outline" class="text-foreground" :disabled="busy" @click="emit('again')">Try again</Button></p>
</template>
