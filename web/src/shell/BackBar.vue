<script setup lang="ts">
import { ArrowLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import PageBar from './PageBar.vue'

/** A page bar with the way back, inside a section. */
defineProps<{ title: string, back?: string, backName?: string }>()
</script>

<template>
  <PageBar>
    <Button v-if="back" variant="ghost" size="icon-sm" class="-ml-2" as-child><RouterLink :to="back" :aria-label="backName ?? 'Back'"><ArrowLeftIcon /></RouterLink></Button>
    <h1 class="truncate font-semibold text-sm">{{ title }}</h1>
    <template #actions><slot /></template>
  </PageBar>
</template>
