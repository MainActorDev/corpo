<script setup lang="ts">
import { CheckIcon } from '@lucide/vue'

/** The square of a checkbox. The button around it holds the role and the name. */
defineProps<{ on: boolean }>()
</script>

<template>
  <span :class="['flex size-4 shrink-0 items-center justify-center rounded-[3px] border', on ? 'border-primary bg-primary text-primary-foreground' : 'border-foreground/35']"><CheckIcon v-if="on" class="size-3" :stroke-width="3" /></span>
</template>
