<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'
import BackBar from '@web/shell/BackBar.vue'
import { skillsAt } from './place'
</script>

<template>
  <main class="flex flex-col">
    <BackBar title="Not in this sketch" />
    <div class="px-4 py-4">
      <p class="font-medium text-[15px] leading-5">This page stays as it is</p>
      <p class="mt-0.5 text-[13px] text-muted-foreground">The skills change nothing here, so the sketch leaves it out.</p>
      <Button variant="outline" class="mt-3" as-child><RouterLink :to="skillsAt()">Open the skills</RouterLink></Button>
    </div>
  </main>
</template>
