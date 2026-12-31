<script setup lang="ts">
import { FolderInputIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
</script>

<template>
  <Button size="sm" variant="outline" as-child><RouterLink to="/company/skills/import"><FolderInputIcon class="size-3.5" />Import</RouterLink></Button>
  <Button size="sm" as-child><RouterLink to="/company/skills/new" aria-label="Write a skill"><PlusIcon class="size-3.5" /><span>Write<span class="max-md:hidden"> a skill</span></span></RouterLink></Button>
</template>
