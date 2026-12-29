<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'

defineProps<{ what: string, to: string, back: string }>()
</script>

<template>
  <div class="px-4 py-4" data-not-found>
    <p class="font-medium text-[15px] leading-5">Not found</p>
    <p class="mt-0.5 text-[13px] text-muted-foreground">{{ what }}</p>
    <Button variant="outline" class="mt-3" as-child><RouterLink :to="to">{{ back }}</RouterLink></Button>
  </div>
</template>
