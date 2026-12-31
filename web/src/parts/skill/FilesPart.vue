<script setup lang="ts">
import type { SizedFile } from '../../../../server/src/api-types.ts'
import { FileTextIcon } from '@lucide/vue'
import { computed, ref } from 'vue'
import { bytes } from '../../state/format'
import Head from '../Head.vue'
import TextFile from '../TextFile.vue'

/** The files of a skill and the text of one. */
const props = defineProps<{ files: SizedFile[] }>()
const picked = ref('SKILL.md')
const file = computed(() => props.files.find(f => f.path === picked.value) ?? props.files[0]!)
const about = (path: string) => path === 'SKILL.md' ? 'What the agent reads first' : path === 'corpo.json' ? 'The settings form' : 'Read when the text points to it'
</script>

<template>
  <section data-name="Files">
    <Head title="Files" as="h3" :count="files.length" />
    <!-- A hundred files must not push the text out of reach. -->
    <ul class="max-h-[24rem] divide-y divide-border/60 overflow-y-auto border-y">
      <li v-for="f in files" :key="f.path"><button type="button" :aria-pressed="file.path === f.path" :data-file="f.path" :class="['flex min-h-9 w-full items-center gap-2.5 px-4 text-left text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11', file.path === f.path ? 'bg-foreground/[0.07]' : 'hover:bg-foreground/[0.035]']" @click="picked = f.path"><FileTextIcon class="size-3.5 shrink-0 text-muted-foreground" /><span class="data truncate">{{ f.path }}</span><span class="flex-1 truncate text-muted-foreground text-xs max-sm:invisible">{{ about(f.path) }}</span><span class="data shrink-0 text-muted-foreground">{{ bytes(f.size) }}</span></button></li>
    </ul>
    <div class="p-4 max-md:p-3"><TextFile :key="file.path" :path="file.path" :text="file.text" language="md" data-text /></div>
  </section>
</template>
