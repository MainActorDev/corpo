<script setup lang="ts">
import { MoonIcon, SunIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { toggleDark, ui } from './story'
</script>

<template>
  <Button variant="ghost" size="icon-sm" :aria-label="ui.dark ? 'Use light theme' : 'Use dark theme'" @click="toggleDark">
    <SunIcon v-if="ui.dark" />
    <MoonIcon v-else />
  </Button>
</template>
