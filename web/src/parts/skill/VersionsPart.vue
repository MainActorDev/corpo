<script setup lang="ts">
import type { SkillDetail, SkillSavedAnswer, SkillVersionAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { ref } from 'vue'
import { announce } from '../../state/announce'
import { when } from '../../state/format'
import { changed, useAnswer } from '../../state/live'
import { useSending } from '../../state/sending'
import { listed, manyLines, skillTouches } from '../../state/skills'
import Ask from '../Ask.vue'
import Head from '../Head.vue'
import Loading from '../Loading.vue'
import TextFile from '../TextFile.vue'

/** As on the profile of an agent: every version, newest first, and the way back is a new one. */
const props = defineProps<{ skill: SkillDetail }>()
const emit = defineEmits<{ reload: [] }>()
const shown = ref<number | null>(null)
const old = useAnswer<SkillVersionAnswer>(() => shown.value === null ? null : `/api/skills/${props.skill.id}/versions/${shown.value}`)

const target = ref(0)
const asking = ref(false)
const { busy, problem, send } = useSending(() => `restore-skill:${props.skill.id}`)
function ask(nr: number) {
  target.value = nr
  problem.value = null
  asking.value = true
}
async function back() {
  const done = await send<SkillSavedAnswer>(`/api/skills/${props.skill.id}/restore`, { basedOn: props.skill.version, version: target.value })
  if (!done)
    // Somebody else was faster. With the newest version the same button works.
    return void (problem.value?.code === 'changed' && emit('reload'))
  asking.value = false
  changed(skillTouches(props.skill.id), done.asOf)
  announce(`Saved as version ${done.version}`)
}
</script>

<template>
  <section class="pb-2" data-name="Versions">
    <Head title="Versions" as="h3" :count="skill.versions.length" />
    <ul class="divide-y divide-border/60 border-t">
      <li v-for="v in skill.versions" :key="v.nr" class="flex flex-wrap items-center gap-x-3 px-4 py-1.5 text-[13px]" :data-version="v.nr">
        <span class="data w-6 shrink-0">{{ v.nr }}</span>
        <span class="min-w-32 flex-1"><span class="block">{{ v.nr === 1 ? 'The first version' : `Changed: ${listed(v.changed) || 'nothing'}` }}</span><span class="block truncate text-muted-foreground text-xs"><span class="data">{{ when(v.createdAt) }}</span>, {{ v.by ?? 'Corpo' }}</span></span>
        <span class="flex gap-1"><Button size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Show version ${v.nr}`" @click="shown = v.nr">Show</Button><Button v-if="v.nr !== skill.version" size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Go back to version ${v.nr}`" @click="ask(v.nr)">Go back</Button><span v-else class="flex items-center px-2.5 text-muted-foreground text-xs">Now</span></span>
      </li>
    </ul>
  </section>

  <Dialog :open="shown !== null" @update:open="shown = null">
    <DialogContent class="max-h-[85dvh] overflow-y-auto sm:max-w-3xl" data-old-version>
      <DialogHeader><DialogTitle class="[overflow-wrap:anywhere] max-md:pr-8">{{ old.data?.version.name ?? skill.name }}, version {{ shown }}</DialogTitle><DialogDescription>{{ old.data ? `Made ${when(old.data.version.createdAt)}. ` : '' }}It can only be read here.</DialogDescription></DialogHeader>
      <Loading v-if="!old.data" :problem="old.problem" @retry="old.reload" />
      <template v-else><TextFile v-for="f in old.data.version.files" :key="f.path" :path="f.path" :text="f.text" language="md" :plain="manyLines(old.data.version.files)" /></template>
    </DialogContent>
  </Dialog>
  <Ask v-model:open="asking" :title="`Go back to version ${target}?`" says="It makes a new version with everything from that one, so nothing is lost. It counts for tasks that start after this." yes="Go back" :busy="busy" :problem="problem" failed="Not changed." @yes="back" />
</template>
