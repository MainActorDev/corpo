<script setup lang="ts">
import type { Skill } from '../skills'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import Ask from '@web/parts/Ask.vue'
import Head from '@web/parts/Head.vue'
import TextFile from '@web/parts/TextFile.vue'
import { when } from '@web/state/format'
import { computed, ref } from 'vue'
import { filesOf, goBack, nowOf } from '../skills'

/** As on the profile of an agent: every version, newest first, and the way back is a new one. */
const props = defineProps<{ skill: Skill }>()
const shown = ref(0)
const old = computed(() => props.skill.versions.find(v => v.nr === shown.value))
const target = ref(0)
const asking = ref(false)
function back() {
  goBack(props.skill, target.value)
  asking.value = false
}
</script>

<template>
  <section class="pb-2" data-name="Versions">
    <Head title="Versions" as="h3" :count="skill.versions.length" />
    <ul class="divide-y divide-border/60 border-t">
      <li v-for="v in skill.versions" :key="v.nr" class="flex flex-wrap items-center gap-x-3 px-4 py-1.5 text-[13px]" :data-version="v.nr">
        <span class="data w-6 shrink-0">{{ v.nr }}</span>
        <span class="min-w-32 flex-1"><span class="block">{{ v.nr === 1 ? 'The first version' : `Changed: ${v.changed}` }}</span><span class="block truncate text-muted-foreground text-xs"><span class="data">{{ when(v.at) }}</span>, {{ v.by }}</span></span>
        <span class="flex gap-1"><Button size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Show version ${v.nr}`" @click="shown = v.nr">Show</Button><Button v-if="v.nr !== nowOf(skill).nr" size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Go back to version ${v.nr}`" @click="target = v.nr; asking = true">Go back</Button><span v-else class="flex items-center px-2.5 text-muted-foreground text-xs">Now</span></span>
      </li>
    </ul>
  </section>
  <Dialog :open="!!old" @update:open="shown = 0">
    <DialogContent class="max-h-[85dvh] overflow-y-auto sm:max-w-3xl" data-old-version>
      <DialogHeader><DialogTitle>{{ skill.name }}, version {{ shown }}</DialogTitle><DialogDescription>{{ old ? `Made ${when(old.at)}. It can only be read here.` : '' }}</DialogDescription></DialogHeader>
      <template v-if="old"><TextFile v-for="f in filesOf(skill.name, old)" :key="f.path" :path="f.path" :text="f.text" language="md" /></template>
    </DialogContent>
  </Dialog>
  <Ask v-model:open="asking" :title="`Go back to version ${target}?`" says="It makes a new version with everything from that one, so nothing is lost. It counts for tasks that start after this." yes="Go back" @yes="back" />
</template>
