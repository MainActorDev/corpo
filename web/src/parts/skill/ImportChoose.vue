<script setup lang="ts">
import { FileTextIcon, FolderInputIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { ref } from 'vue'

/** The first half of the import: a folder or one file. Nothing is saved here. */
defineProps<{ busy: boolean, says: string }>()
const emit = defineEmits<{ take: [files: File[]] }>()
const folder = ref<HTMLInputElement | null>(null)
const file = ref<HTMLInputElement | null>(null)
function take(e: Event) {
  const input = e.target as HTMLInputElement
  const files = [...input.files ?? []]
  // Else the same folder chosen again would be no change, and nothing would happen.
  input.value = ''
  emit('take', files)
}
</script>

<template>
  <div class="overflow-y-auto">
    <div class="mx-auto w-full max-w-xl px-4 py-16 max-md:py-8" data-choose>
      <h2 class="font-semibold text-lg leading-6 tracking-tight">Import a skill</h2>
      <p class="mt-1 text-[13px] text-muted-foreground leading-5">Choose the folder of a skill, or only its SKILL.md. You read everything before it is saved.</p>
      <div class="mt-4 flex flex-wrap gap-2"><Button :disabled="busy" data-take @click="folder?.click()"><FolderInputIcon />Choose a folder</Button><Button variant="outline" :disabled="busy" data-take-file @click="file?.click()"><FileTextIcon />Choose a file</Button></div>
      <input ref="folder" type="file" webkitdirectory hidden data-folder @change="take">
      <input ref="file" type="file" hidden data-one-file @change="take">
      <p v-if="says" role="alert" class="mt-4 text-[13px] text-bad [overflow-wrap:anywhere]" data-choose-problem>{{ says }}</p>
      <p v-if="busy" role="status" class="mt-4 text-[13px] text-muted-foreground">Reading the files</p>
      <p class="mt-4 text-muted-foreground text-xs leading-4">Text files only. SKILL.md up to 64 KB, at most 100 files, 1 MB in total.</p>
    </div>
  </div>
</template>
