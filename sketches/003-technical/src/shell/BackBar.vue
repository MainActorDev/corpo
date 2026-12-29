<script setup lang="ts">
import { ArrowLeftIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { phone } from '../size'
import PageBar from './PageBar.vue'

/** A page bar with the way back: on a phone always, on a computer only inside a section. */
withDefaults(defineProps<{ title: string, back?: string, backName?: string }>(), { back: '', backName: 'Back' })
</script>

<template>
  <PageBar data-name="Page bar">
    <Button v-if="back || phone" variant="ghost" size="icon-sm" class="-ml-2" :aria-label="backName" v-to="back || '/more'"><ArrowLeftIcon /></Button>
    <h1 class="truncate font-semibold text-sm">{{ title }}</h1>
    <template #actions><slot /></template>
  </PageBar>
</template>
