<script setup lang="ts">
import { ChevronRightIcon, LogOutIcon, MoonIcon, ServerIcon, SparkleIcon, WifiIcon, WifiOffIcon } from '@lucide/vue'
import { useRouter } from 'vue-router'
import { brokenModels, company, server, setDark, setOnline, ui, waitingPlugins } from '../state'
import { nav } from '../shell/nav'
import PageBar from '../shell/PageBar.vue'

const router = useRouter()
const row = 'flex h-14 w-full items-center gap-4 rounded-md px-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-accent'
function signOut() {
  ui.signedIn = false
  router.push('/signin')
}
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 class="font-semibold">More</h1></PageBar>
    <div class="flex-1 overflow-y-auto px-3 py-4">
      <div class="px-2 pb-5"><p class="font-semibold text-xl tracking-tight">{{ company }}</p><p class="mt-1 flex items-center gap-2 text-muted-foreground text-sm"><ServerIcon class="size-4" />{{ server }}</p></div>
      <ul class="divide-y border-y">
        <li v-for="n in nav.slice(2)" :key="n.to"><RouterLink :to="n.to" :class="row"><component :is="n.icon" class="size-5 text-muted-foreground" /><span class="flex-1">{{ n.label }}</span><span v-if="n.label === 'Plugins' && waitingPlugins.length" class="text-muted-foreground text-sm">1 asks for access</span><span v-if="n.label === 'Settings' && brokenModels.length" class="text-muted-foreground text-sm">1 AI model is off</span><ChevronRightIcon class="size-4 text-muted-foreground" /></RouterLink></li>
      </ul>
      <ul class="mt-6 divide-y border-y">
        <li><button type="button" :class="row" @click="setDark(!ui.dark)"><MoonIcon class="size-5 text-muted-foreground" /><span class="flex-1">Theme</span><span class="text-muted-foreground text-sm">{{ ui.dark ? 'Dark' : 'Light' }}</span></button></li>
        <li><button type="button" :class="row" @click="setOnline(!ui.online)"><component :is="ui.online ? WifiIcon : WifiOffIcon" class="size-5 text-muted-foreground" /><span class="flex-1">Demo: connection</span><span class="text-muted-foreground text-sm">{{ ui.online ? 'Server connected' : 'Reconnecting' }}</span></button></li>
        <li><RouterLink to="/setup" :class="row"><SparkleIcon class="size-5 text-muted-foreground" />Demo: first-time setup</RouterLink></li>
        <li><button type="button" :class="row" @click="signOut"><LogOutIcon class="size-5 text-muted-foreground" />Sign out</button></li>
      </ul>
    </div>
  </main>
</template>
