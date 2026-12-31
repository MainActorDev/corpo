<script setup lang="ts">
import { FileTextIcon, FolderInputIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useRouter } from 'vue-router'
import { skillsAt } from '../place'

/** The first half of the import: a folder or one file. Nothing is saved here. */
const router = useRouter()
const take = () => router.push(`${skillsAt()}/import?check=1`)
</script>

<template>
  <div class="overflow-y-auto">
    <div class="mx-auto w-full max-w-xl px-4 py-16 max-md:py-8" data-choose>
      <h2 class="font-semibold text-lg leading-6 tracking-tight">Import a skill</h2>
      <p class="mt-1 text-[13px] text-muted-foreground leading-5">Choose the folder of a skill, or only its SKILL.md. You read everything before it is saved.</p>
      <div class="mt-4 flex flex-wrap gap-2"><Button data-take @click="take"><FolderInputIcon />Choose a folder</Button><Button variant="outline" @click="take"><FileTextIcon />Choose a file</Button></div>
      <p class="mt-4 text-muted-foreground text-xs leading-4">Text files only. SKILL.md up to 64 KB, at most 100 files, 1 MB in total.</p>
    </div>
  </div>
</template>
