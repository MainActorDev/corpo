<script setup lang="ts">
import type { QuestionsAnswer } from '../../server/src/api-types.ts'
import { AlertCircleIcon, WifiOffIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { announce, said } from './state/announce'
import { connection, tryNow, useAnswer } from './state/live'
import { useToolNames } from './state/plugin-tools'
import { session } from './state/session'
import BottomBar from './shell/BottomBar.vue'
import IconRail from './shell/IconRail.vue'
import UnsavedChange from './shell/UnsavedChange.vue'
import { atLeast } from './size'

const route = useRoute()
const wide = atLeast(768)
const shell = computed(() => route.matched.length > 0 && !route.meta.bare)
const questions = useAnswer<QuestionsAnswer>(() => session.signedIn && shell.value ? '/api/questions' : null)
const open = computed(() => questions.data ? questions.data.questions.length + questions.data.paused.length : 0)
const failed = ref(false)
useToolNames()
watch(() => questions.data, (now, before) => {
  const fresh = before && now?.questions.find(q => !before.questions.some(b => b.id === q.id))
  if (fresh)
    announce(`${fresh.agent.name} needs you: ${fresh.text}`)
})
watch(() => route.path, () => failed.value = false)
</script>

<template>
  <RouterView v-if="!shell" />
  <div v-else class="flex h-dvh overflow-hidden">
    <IconRail v-if="wide" :open="open" @failed="failed = true" />
    <div class="flex flex-1 flex-col">
      <div v-if="connection.notice" role="status" class="flex shrink-0 items-center gap-3 border-b bg-ask/10 px-4 py-1.5 text-[13px]" data-offline>
        <WifiOffIcon class="size-3.5 shrink-0 text-ask" />
        <p class="flex-1"><span class="font-medium">Reconnecting.</span> You see the last known state. Agents keep working on the server.</p>
        <Button size="sm" variant="outline" @click="tryNow">Try now</Button>
      </div>
      <div v-if="failed" role="alert" class="flex shrink-0 items-center gap-3 border-b bg-bad/10 px-4 py-1.5 text-[13px]" data-sign-out-failed>
        <AlertCircleIcon class="size-3.5 shrink-0 text-bad" />
        <p class="flex-1">You are still signed in, because the server cannot be reached.</p>
        <Button size="sm" variant="outline" @click="failed = false">Close</Button>
      </div>
      <UnsavedChange />
      <RouterView v-slot="{ Component }">
        <component :is="Component" class="min-h-0 flex-1" />
      </RouterView>
      <BottomBar v-if="!wide && !route.meta.focus" :open="open" @failed="failed = true" />
    </div>
  </div>
  <p class="sr-only" role="status" data-said>{{ said }}</p>
</template>
