<script setup lang="ts">
import { onBeforeUnmount, nextTick, ref } from 'vue'
import { useRoute } from 'vue-router'
import PluginMark from '../parts/PluginMark.vue'
import { more } from './nav'
import { usePluginPages } from './plugin-pages'

/**
 * Plugins in the rail. With pages of plugins it opens a list beside the rail, by mouse, click and keyboard. Passing over it
 * with the mouse never takes the keyboard away from what the owner is typing in.
 */
const props = defineProps<{ look: (on: boolean) => unknown[] }>()
const route = useRoute()
const pages = usePluginPages()
const entry = more.find(m => m.to === '/plugins')!
const open = ref(false)
const top = ref(0)
const box = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)
/** The mouse opened it, so a click keeps it open and does not close it. */
let byMouse = false
let timer: ReturnType<typeof setTimeout> | undefined

function show() {
  clearTimeout(timer)
  // The last plugin with a page can be removed while the mouse waits here.
  if (!button.value)
    return
  top.value = button.value.getBoundingClientRect().top
  open.value = true
}
function hide() {
  clearTimeout(timer)
  open.value = byMouse = false
}
function over(e: PointerEvent) {
  clearTimeout(timer)
  if (e.pointerType === 'mouse' && !open.value && pages.value.length)
    timer = setTimeout(() => { byMouse = true; show() }, 120)
}
function out() {
  clearTimeout(timer)
  if (byMouse)
    timer = setTimeout(hide, 250)
}
function press() {
  if (open.value && !byMouse)
    return hide()
  byMouse = false
  show()
}
const links = () => [...box.value?.querySelectorAll<HTMLElement>('[data-submenu] a') ?? []]
function keys(e: KeyboardEvent) {
  if (!pages.value.length)
    return
  const all = links()
  const at = all.indexOf(document.activeElement as HTMLElement)
  if (e.key === 'Escape' || e.key === 'ArrowLeft') {
    if (!open.value)
      return
    hide()
    button.value?.focus()
  }
  else if (at < 0 && (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
    byMouse = false
    show()
    void nextTick(() => links()[0]?.focus())
  }
  else if (at >= 0 && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
    all.at(e.key === 'Home' ? 0 : e.key === 'End' ? -1 : (at + (e.key === 'ArrowDown' ? 1 : -1)) % all.length)?.focus()
  }
  else { return }
  e.preventDefault()
}
/** The focus went somewhere else, also into the frame of a page. */
function left(e: FocusEvent) {
  if (!byMouse && !box.value?.contains(e.relatedTarget as Node | null))
    hide()
}
const outside = (e: Event) => { if (open.value && !box.value?.contains(e.target as Node)) hide() }
document.addEventListener('pointerdown', outside)
window.addEventListener('blur', hide)
onBeforeUnmount(() => {
  clearTimeout(timer)
  document.removeEventListener('pointerdown', outside)
  window.removeEventListener('blur', hide)
})
const here = (to: string) => to === '/plugins' ? route.path.startsWith('/plugins') && !route.path.endsWith('/page') : route.path === to
const row = (to: string) => ['flex min-h-8 items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', here(to) && 'bg-foreground/[0.07] font-medium']
</script>

<template>
  <li ref="box" @pointerenter="over" @pointerleave="out" @keydown="keys" @focusout="left">
    <RouterLink v-if="!pages.length" :to="entry.to" :aria-current="route.path.startsWith('/plugins') ? 'page' : undefined" :class="props.look(route.path.startsWith('/plugins'))"><slot /></RouterLink>
    <template v-else>
      <button ref="button" type="button" :aria-expanded="open" aria-controls="plugin-pages" :aria-current="route.path.startsWith('/plugins') ? 'page' : undefined" :class="[props.look(route.path.startsWith('/plugins')), 'w-full']" data-plugins-menu @click="press"><slot /></button>
      <ul v-if="open" id="plugin-pages" class="fixed left-16 z-50 ml-1 w-60 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md" :style="{ top: `${top}px`, maxHeight: `calc(100dvh - ${top}px - 8px)` }" aria-label="Plugins" data-submenu>
        <li><RouterLink to="/plugins" :aria-current="here('/plugins') ? 'true' : undefined" :class="row('/plugins')" @click="hide"><component :is="entry.icon" class="size-5 shrink-0 p-0.5 text-muted-foreground" :stroke-width="1.75" />All plugins</RouterLink></li>
        <li v-for="p in pages" :key="p.id"><RouterLink :to="p.to" :aria-current="here(p.to) ? 'true' : undefined" :class="row(p.to)" :title="p.name" @click="hide"><PluginMark :id="p.id" /><span class="truncate">{{ p.name }}</span></RouterLink></li>
      </ul>
    </template>
  </li>
</template>
