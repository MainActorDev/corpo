<script setup lang="ts">
import type { CatalogueAnswer } from '../missing'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import PluginMark from '@web/parts/PluginMark.vue'
import { useAnswer } from '@web/state/live'
import { computed } from 'vue'

/** No project has a brief and no schedule makes one. The way starts at the plugins. */
const answer = useAnswer<CatalogueAnswer>('/api/catalogue')
const installed = computed(() => !!answer.data?.plugins.find(p => p.id === 'morning-brief')?.installed)
</script>

<template>
  <section class="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-5" data-today="first">
    <PluginMark id="morning-brief" class="size-10" />
    <div class="min-w-56 flex-1"><h2 class="font-semibold text-xl leading-7 tracking-tight">A brief could stand here every morning</h2><p class="mt-0.5 max-w-2xl text-muted-foreground text-sm leading-5">{{ installed ? 'The plugin Morning brief is installed. Two things are left to do.' : 'The plugin Morning brief reads the sources that you choose, and an agent writes the few things that matter.' }}</p></div>
    <Button as-child class="max-sm:w-full"><RouterLink :to="installed ? '/plugins/morning-brief' : '/plugins'" data-to-plugins>{{ installed ? 'Go on' : 'Open Plugins' }}</RouterLink></Button>
  </section>
</template>
