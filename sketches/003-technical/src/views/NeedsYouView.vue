<script setup lang="ts">
import { CheckCircleIcon, HandIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import NeedsDirection from '../parts/NeedsDirection.vue'
import NeedsTime from '../parts/NeedsTime.vue'
import PluginMark from '../parts/PluginMark.vue'
import PageBar from '../shell/PageBar.vue'
import { needsYou, waitingPlugins } from '../state'
</script>

<template>
  <main class="flex flex-col" data-name="Needs you">
    <PageBar><h1 class="font-semibold text-sm">Needs you</h1><span class="data text-muted-foreground">{{ needsYou.length }}</span></PageBar>
    <div class="flex-1 overflow-y-auto">
      <div class="divide-y border-b">
        <template v-for="t in needsYou" :key="t.id"><NeedsDirection v-if="t.status === 'needs'" /><NeedsTime v-else :thread="t" /></template>
        <article v-for="p in waitingPlugins" :key="p.id" class="flex items-center gap-3 p-4"><PluginMark :id="p.id" class="size-8" /><div class="flex-1"><h3 class="flex items-center gap-1.5 font-semibold text-sm"><HandIcon class="size-3.5 shrink-0 text-ask" />{{ p.name }} asks for new access</h3><p class="text-[13px] text-muted-foreground">{{ p.wants!.why }}</p></div><Button variant="outline" v-to="`/plugins/${p.id}`">Review</Button></article>
      </div>
      <div v-if="!needsYou.length" class="flex items-center gap-2 px-4 py-4 text-[13px] text-muted-foreground"><CheckCircleIcon class="size-4 text-ok" />Nothing needs you right now</div>
    </div>
  </main>
</template>
