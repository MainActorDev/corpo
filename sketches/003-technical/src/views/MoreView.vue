<script setup lang="ts">
import { ChevronRightIcon, LogOutIcon, MoonIcon, ServerIcon, SparkleIcon, WifiIcon, WifiOffIcon } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { brokenModels, company, server, setDark, setOnline, settings, ui, waitingPlugins } from '../state'
import { nav } from '../shell/nav'
import PageBar from '../shell/PageBar.vue'

const router = useRouter()
const row = 'flex h-12 w-full items-center gap-3 px-4 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset active:bg-accent'
function signOut() {
  ui.signedIn = false
  router.push('/signin')
}
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 class="font-semibold text-sm">More</h1></PageBar>
    <div class="flex-1 overflow-y-auto">
      <div class="px-4 py-3"><p class="font-semibold text-base">{{ company }}</p><p class="data flex items-center gap-2 text-muted-foreground"><ServerIcon class="size-3.5" />{{ server }}, {{ settings.server.version }}</p></div>
      <ul class="divide-y divide-border/60 border-y">
        <li v-for="n in nav.slice(2)" :key="n.to"><RouterLink :to="n.to" :class="row"><component :is="n.icon" class="size-4 text-muted-foreground" /><span class="flex-1">{{ n.label }}</span><span v-if="n.label === 'Plugins' && waitingPlugins.length" class="text-muted-foreground text-xs">1 asks for access</span><span v-if="n.label === 'Settings' && brokenModels.length" class="text-muted-foreground text-xs">1 AI model is off</span><ChevronRightIcon class="size-4 text-muted-foreground" /></RouterLink></li>
      </ul>
      <ul class="mt-4 divide-y divide-border/60 border-y">
        <li><button type="button" :class="row" @click="setDark(!ui.dark)"><MoonIcon class="size-4 text-muted-foreground" /><span class="flex-1">Theme</span><span class="text-muted-foreground text-xs">{{ ui.dark ? 'Dark' : 'Light' }}</span></button></li>
        <li><button type="button" :class="row" @click="setOnline(!ui.online)"><component :is="ui.online ? WifiIcon : WifiOffIcon" class="size-4 text-muted-foreground" /><span class="flex-1">Demo: connection</span><span class="text-muted-foreground text-xs">{{ ui.online ? 'Server connected' : 'Reconnecting' }}</span></button></li>
        <li><RouterLink to="/setup" :class="row"><SparkleIcon class="size-4 text-muted-foreground" />Demo: first-time setup</RouterLink></li>
        <li><button type="button" :class="row" @click="signOut"><LogOutIcon class="size-4 text-muted-foreground" />Sign out</button></li>
      </ul>
    </div>
  </main>
</template>
