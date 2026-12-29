<script setup lang="ts">
import { LogOutIcon, MoonIcon, ServerIcon, SparkleIcon, SunIcon, UserRoundIcon, WifiIcon, WifiOffIcon } from '@lucide/vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { useRouter } from 'vue-router'
import { company, server, setDark, setOnline, ui } from '../state'

const router = useRouter()
function signOut() {
  ui.signedIn = false
  router.push('/signin')
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger class="relative flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none ring-1 ring-border transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Your account">
      <UserRoundIcon class="size-4" />
    </DropdownMenuTrigger>
    <DropdownMenuContent side="right" align="end" :side-offset="10" class="w-64">
      <DropdownMenuLabel class="pb-0">Owner, {{ company }}</DropdownMenuLabel>
      <p class="flex items-center gap-2 px-2 pt-1 pb-2 text-muted-foreground text-xs"><ServerIcon class="size-3.5" />{{ server }}</p>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="setDark(!ui.dark)"><SunIcon v-if="ui.dark" /><MoonIcon v-else />{{ ui.dark ? 'Use light theme' : 'Use dark theme' }}</DropdownMenuItem>
      <DropdownMenuItem @select="setOnline(!ui.online)"><WifiOffIcon v-if="ui.online" /><WifiIcon v-else />{{ ui.online ? 'Demo: lose the connection' : 'Demo: connect again' }}</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="router.push('/setup')"><SparkleIcon />Demo: first-time setup</DropdownMenuItem>
      <DropdownMenuItem @select="signOut"><LogOutIcon />Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
