<script setup lang="ts">
import { WifiOffIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useRoute } from 'vue-router'
import BottomBar from './shell/BottomBar.vue'
import IconRail from './shell/IconRail.vue'
import SearchDialog from './shell/SearchDialog.vue'
import { atLeast, frozen } from './size'
import { setOnline, ui } from './state'

const route = useRoute()
const wide = atLeast(768)
</script>

<template>
  <RouterView v-if="route.meta.bare" :key="ui.drawing" />
  <div v-else class="flex h-dvh overflow-hidden" data-name="App">
    <IconRail v-if="wide" />
    <div class="flex flex-1 flex-col">
      <div v-if="!ui.online" role="status" data-name="Connection notice" class="flex shrink-0 items-center gap-3 border-b bg-ask/10 px-4 py-1.5 text-[13px]" data-offline>
        <WifiOffIcon class="size-3.5 shrink-0 text-ask" />
        <p class="flex-1"><span class="font-medium">Reconnecting.</span> Agents keep working on the server. Your messages wait here.</p>
        <Button size="sm" variant="outline" @click="setOnline(true)">Try now</Button>
      </div>
      <RouterView v-slot="{ Component }">
        <component :is="Component" :key="ui.drawing" class="min-h-0 flex-1" />
      </RouterView>
      <BottomBar v-if="!wide && !route.meta.focus" />
    </div>
    <SearchDialog v-if="!frozen.on" />
  </div>
</template>
