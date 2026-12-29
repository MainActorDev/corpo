<script setup lang="ts">
import { setTextSize, textSize } from '../../state/look'
import { dark, setDark } from '../../state/theme'
import RoleMark from '../../parts/RoleMark.vue'
import Segments from '../../parts/Segments.vue'
import SettingRow from '../../parts/SettingRow.vue'
import Page from './Page.vue'

/** The colours of the pictures are the real ones of each theme, so they stay the same in both. */
const themes = [
  { id: 'light', name: 'Light', dark: false, page: '#ffffff', rail: '#f8f8f9', line: '#dbdbde', text: '#161618', quiet: '#c9c9ce', blue: '#1556e9', ok: '#116a35' },
  { id: 'dark', name: 'Dark', dark: true, page: '#101011', rail: '#0b0b0c', line: '#28282c', text: '#e9e9ec', quiet: '#3f3f45', blue: '#4f9cf8', ok: '#4dcc82' },
]
/** One stop for the Tab key, and the arrows change the choice, as in every group of radio buttons. */
function move(e: KeyboardEvent) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key))
    return
  e.preventDefault()
  setDark(!dark.value)
  ;(e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-theme=${dark.value ? 'dark' : 'light'}]`)?.focus()
}
</script>

<template>
  <Page title="Appearance" note="For this device">
    <div class="flex gap-4 border-b p-4 max-sm:flex-col" role="radiogroup" aria-label="Theme" @keydown="move">
      <button v-for="t in themes" :key="t.id" type="button" role="radio" :aria-checked="dark === t.dark" :aria-label="t.name" :tabindex="dark === t.dark ? 0 : -1" :data-theme="t.id" :class="['w-88 max-w-full overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring', dark === t.dark ? 'border-primary' : 'hover:border-foreground/40']" @click="setDark(t.dark)">
        <!-- A small picture of the real screen, in that theme -->
        <span class="flex h-44" :style="{ background: t.page, color: t.text }" aria-hidden="true">
          <span class="flex w-8 flex-col items-center gap-2 border-r py-2" :style="{ background: t.rail, borderColor: t.line }"><span class="size-3.5 rounded-[3px]" :style="{ background: t.text }" /><span v-for="n in 5" :key="n" class="size-2.5 rounded-[2px]" :style="{ background: t.quiet }" /></span>
          <span class="flex flex-1 flex-col">
            <span class="flex h-7 items-center border-b px-2.5 font-medium text-xs" :style="{ borderColor: t.line }">Build the signup form</span>
            <span v-for="(w, i) in [62, 80, 48, 70, 56]" :key="i" class="flex h-6 items-center gap-2 border-b px-2.5" :style="{ borderColor: t.line }"><span class="h-1.5 w-5" :style="{ background: t.quiet }" /><span class="h-1.5" :style="{ width: `${w}%`, background: i === 2 ? t.text : t.quiet }" /><span class="ml-auto size-2 rounded-[1px]" :style="{ background: t.ok }" /></span>
            <span class="mt-auto flex justify-end p-2"><span class="h-4 w-14 rounded-[3px]" :style="{ background: t.blue }" /></span>
          </span>
        </span>
        <span class="flex h-9 items-center gap-2 border-t bg-card px-3 text-[13px]"><span :class="['flex size-3.5 items-center justify-center rounded-full border', dark === t.dark ? 'border-primary' : 'border-foreground/40']"><span v-if="dark === t.dark" class="size-2 rounded-full bg-primary" /></span>{{ t.name }}</span>
      </button>
    </div>
    <div class="border-b"><SettingRow name="Text size in chats" note="Tables and code keep their size"><Segments :model-value="textSize" label="Text size" :options="[['normal', 'Normal'], ['large', 'Large']]" @update:model-value="setTextSize" /></SettingRow></div>
    <div class="flex gap-2.5 px-4 py-4" data-name="Example"><RoleMark name="Product Manager" class="size-6" /><div class="flex-1"><p class="flex h-6 items-center gap-2 font-semibold text-[13px]">Product Manager<span class="data font-normal text-muted-foreground">09:38</span></p><p class="text-sm" data-chat-text>The main message will be control: see what agents do, and stop them when you need to.</p></div></div>
  </Page>
</template>
