<script setup lang="ts">
import { AlertCircleIcon } from '@lucide/vue'
</script>

<template>
  <div class="space-y-8">
    <div>
      <p class="font-semibold text-2xl tracking-tight">Try Steward first</p>
      <p class="mt-4 font-medium text-sm">Work email</p>
      <div class="mt-2 flex gap-2"><span class="flex h-11 flex-1 items-center rounded-md border px-3 text-muted-foreground shadow-xs">you@company.com</span><span class="flex h-11 items-center rounded-md bg-foreground px-6 font-medium text-background">Join</span></div>
      <p class="mt-2 text-muted-foreground text-sm">One email when it is ready.</p>
    </div>
    <div class="border-t pt-6">
      <p class="font-medium text-sm">Work email</p>
      <div class="mt-2 flex gap-2"><span class="flex h-11 flex-1 items-center rounded-md border border-destructive px-3 ring-[3px] ring-destructive/20">sam@company</span><span class="flex h-11 items-center rounded-md bg-foreground px-6 font-medium text-background">Join</span></div>
      <p class="mt-2 flex items-center gap-1.5 text-red-600 text-sm dark:text-red-400"><AlertCircleIcon class="size-4" />Add the ending, like .com</p>
    </div>
  </div>
</template>
