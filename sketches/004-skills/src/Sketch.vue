<script setup lang="ts">
import { MoonIcon, SunIcon } from '@lucide/vue'
import CorpoApp from '@web/App.vue'
import { dark, setDark } from '@web/state/theme'
import { useTitle } from '@vueuse/core'
import { computed, onErrorCaptured, watch } from 'vue'
import { useRoute } from 'vue-router'
import { design, fresh, history, open, screens, turn } from './place'

/** The bar of the sketch above the app. It opens every screen of both designs. */
const route = useRoute()
useTitle('Corpo skills, two sketches')
const designs = [['a', 'A', 'In Company'], ['b', 'B', 'Library']] as const
const screen = computed(() => {
  void route.fullPath
  return screens.find(s => s.at.replace('~', design.value === 'a' ? '/company/skills' : '/skills') === history.location)
})
const go = (e: Event) => { const to = (e.target as HTMLSelectElement).value; if (to) open(design.value, to) }
/** Long pages open at the part that is new. */
const parts: Record<string, string> = { agent: '[data-agent-skills]', hire: '[data-hire-skills]' }
watch(() => [fresh.value, screen.value?.id], () => setTimeout(() => {
  const part = document.querySelector(parts[screen.value?.id ?? ''] ?? 'none')
  if (part && part.getBoundingClientRect().bottom > innerHeight) part.scrollIntoView({ block: part.clientHeight < innerHeight - 150 ? 'nearest' : 'start' })
}, 150), { immediate: true })
onErrorCaptured(e => { console.error(e) })
const ring = 'outline-none focus-visible:ring-2 focus-visible:ring-ring'
</script>

<template>
  <div class="flex h-full flex-col">
    <div class="sketch-bar shrink-0" role="region" aria-label="Sketch" data-bar>
      <div class="flex min-h-11 items-center gap-2 px-3 max-md:px-2">
        <span class="shrink-0 font-medium text-ask text-xs max-md:sr-only">Sketch</span>
        <div class="flex shrink-0 overflow-hidden rounded-md border border-foreground/25 bg-background" role="group" aria-label="Design">
          <button v-for="[id, letter, name] in designs" :key="id" type="button" :aria-pressed="design === id" :aria-label="`Design ${letter}, ${name}`" :data-design="id" :class="['tap flex h-7 items-center justify-center px-2.5 text-[13px] max-md:w-11', ring, 'focus-visible:ring-inset', design === id ? 'bg-foreground font-medium text-background' : '']" @click="design !== id && turn(id, history.location)">{{ letter }}<span class="ml-1.5 max-md:hidden">{{ name }}</span></button>
        </div>
        <select :value="screen?.id ?? ''" aria-label="Screen" :class="['h-7.5 w-64 rounded-md border border-foreground/25 bg-background px-2 text-[13px] max-md:h-11 max-md:flex-1 max-md:text-base', ring]" data-screen @change="go"><option value="" disabled>Another page</option><option v-for="s in screens" :key="s.id" :value="s.id">{{ s.name }}</option></select>
        <span v-if="screen && 'note' in screen" class="truncate text-xs max-lg:hidden" data-note>{{ screen.note }}</span>
        <span class="flex-1 max-md:hidden" />
        <button type="button" :aria-label="dark ? 'Use light theme' : 'Use dark theme'" :class="['flex size-7.5 shrink-0 items-center justify-center rounded-md border border-foreground/25 bg-background max-md:size-11', ring]" data-theme @click="setDark(!dark)"><SunIcon v-if="dark" class="size-4" /><MoonIcon v-else class="size-4" /></button>
      </div>
      <p v-if="screen && 'note' in screen" class="px-3 pb-1.5 text-xs lg:hidden">{{ screen.note }}</p>
    </div>
    <div class="min-h-0 flex-1" data-app><CorpoApp :key="fresh" /></div>
  </div>
</template>
