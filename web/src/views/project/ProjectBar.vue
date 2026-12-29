<script setup lang="ts">
import { ArrowLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import PageBar from '../../shell/PageBar.vue'
import { phone } from '../../size'

defineProps<{ name: string }>()
</script>

<template>
  <PageBar class="shrink-0">
    <Button v-if="phone" variant="ghost" size="icon-sm" class="-ml-2" as-child><RouterLink to="/projects" aria-label="All projects and threads"><ArrowLeftIcon /></RouterLink></Button>
    <slot />
    <h1 class="truncate font-semibold text-sm">{{ name }}</h1>
    <template #actions><slot name="team" /></template>
  </PageBar>
</template>
