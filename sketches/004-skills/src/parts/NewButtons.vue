<script setup lang="ts">
import { FolderInputIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { skillsAt } from '../place'
</script>

<template>
  <Button size="sm" variant="outline" as-child><RouterLink :to="`${skillsAt()}/import`"><FolderInputIcon class="size-3.5" />Import</RouterLink></Button>
  <Button size="sm" as-child><RouterLink :to="`${skillsAt()}/new`" aria-label="Write a skill"><PlusIcon class="size-3.5" /><span>Write<span class="max-md:hidden"> a skill</span></span></RouterLink></Button>
</template>
