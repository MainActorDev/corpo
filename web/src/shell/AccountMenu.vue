<script setup lang="ts">
import { LogOutIcon, MoonIcon, ServerIcon, SunIcon, UserRoundIcon } from '@lucide/vue'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { useRouter } from 'vue-router'
import { session, signOut } from '../state/session'
import { dark, setDark } from '../state/theme'
import { more } from './nav'

/** `tab` is the form in the bar at the bottom of a phone. */
defineProps<{ tab?: boolean }>()
const emit = defineEmits<{ failed: [] }>()
const router = useRouter()
const server = location.host

async function leave() {
  try {
    await signOut()
    await router.push('/sign-in')
  }
  catch {
    // Signed out elsewhere already: the page is on its way to sign-in. Otherwise the owner must know that the session lives on.
    if (session.signedIn)
      emit('failed')
  }
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger v-if="tab" class="flex h-14 flex-col items-center justify-center gap-1 text-muted-foreground text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset" data-account>
      <UserRoundIcon class="size-5" :stroke-width="1.75" />Account
    </DropdownMenuTrigger>
    <DropdownMenuTrigger v-else class="relative flex size-8 items-center justify-center rounded-md text-muted-foreground outline-none ring-1 ring-border transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label="Your account" data-account>
      <UserRoundIcon class="size-4" />
    </DropdownMenuTrigger>
    <DropdownMenuContent :side="tab ? 'top' : 'right'" align="end" :side-offset="10" :collision-padding="tab ? 8 : 0" class="w-64">
      <DropdownMenuLabel class="truncate pb-0">{{ session.name }}</DropdownMenuLabel>
      <p class="flex items-center gap-2 px-2 pt-1 pb-2 text-muted-foreground text-xs"><ServerIcon class="size-3.5" />{{ server }}</p>
      <DropdownMenuSeparator />
      <template v-if="tab"><DropdownMenuItem v-for="m in more" :key="m.to" @select="router.push(m.to)"><component :is="m.icon" />{{ m.name }}</DropdownMenuItem><DropdownMenuSeparator /></template>
      <DropdownMenuItem @select="setDark(!dark)"><SunIcon v-if="dark" /><MoonIcon v-else />{{ dark ? 'Use light theme' : 'Use dark theme' }}</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem @select="leave"><LogOutIcon />Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
