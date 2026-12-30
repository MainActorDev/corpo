<script setup lang="ts">
import type { TextOf } from '../skills'
import { FileTextIcon } from '@lucide/vue'
import Head from '@web/parts/Head.vue'
import Pick from '@web/parts/Pick.vue'
import TextFile from '@web/parts/TextFile.vue'
import { bytes } from '@web/state/format'
import { computed, ref } from 'vue'
import { sizeOf } from '../skills'
import FileTabs from './FileTabs.vue'

/** The files of a skill and the text of one. `rows` is the table of design A, otherwise tabs. */
const props = defineProps<{ files: TextOf[], rows?: boolean }>()
const picked = ref('SKILL.md')
const file = computed(() => props.files.find(f => f.path === picked.value) ?? props.files[0]!)
const about = (path: string) => path === 'SKILL.md' ? 'What the agent reads first' : path === 'corpo.json' ? 'The settings form' : 'Read when the text points to it'
</script>

<template>
  <section data-name="Files">
    <template v-if="rows">
      <Head title="Files" as="h3" :count="files.length" />
      <ul class="divide-y divide-border/60 border-y">
        <li v-for="f in files" :key="f.path"><button type="button" :aria-pressed="file.path === f.path" :data-file="f.path" :class="['flex min-h-9 w-full items-center gap-2.5 px-4 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11', file.path === f.path ? 'bg-foreground/[0.07]' : 'hover:bg-foreground/[0.035]']" @click="picked = f.path"><FileTextIcon class="size-3.5 shrink-0 text-muted-foreground" /><span class="data truncate">{{ f.path }}</span><span class="flex-1 truncate text-muted-foreground text-xs max-sm:invisible">{{ about(f.path) }}</span><span class="data shrink-0 text-muted-foreground">{{ bytes(sizeOf(f.text)) }}</span></button></li>
      </ul>
    </template>
    <div v-else class="border-b px-2.5 py-1.5">
      <Pick v-if="files.length > 6" v-model="picked" label="File" :options="files.map(f => [f.path, f.path] as const)" />
      <FileTabs v-else v-model="picked" :files="files.map(f => f.path)" />
    </div>
    <div class="p-4 max-md:p-3"><TextFile :key="file.path" :path="file.path" :text="file.text" language="md" data-text /></div>
  </section>
</template>
