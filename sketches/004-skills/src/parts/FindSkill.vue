<script setup lang="ts">
import { SearchIcon } from '@lucide/vue'
import { Input } from '@repo/shadcn-vue/components/ui/input'

const text = defineModel<string>({ required: true })
</script>

<template>
  <span class="relative block"><SearchIcon class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" /><Input v-model="text" type="search" aria-label="Find a skill" placeholder="Find a skill" autocomplete="off" class="h-7 pl-8 max-md:text-base" data-find /></span>
</template>
