<script setup lang="ts">
import type { PackageSkill } from '../../../../server/src/api-types.ts'
import { FileTextIcon } from '@lucide/vue'
import { computed, ref } from 'vue'
import Differences from '../../parts/Differences.vue'
import Segments from '../../parts/Segments.vue'
import TextFile from '../../parts/TextFile.vue'
import { bytes } from '../../state/format'
import { sizeOf } from '../../state/skills'

/** Every file of one skill in a package, whole, and next to the text that the owner has now. */
const props = defineProps<{ skill: PackageSkill }>()
/** `before` is his text and `after` the new one, null where there is none. */
interface Entry { path: string, size: number, word: string, before: string | null, after: string | null }
const files = computed((): Entry[] => {
  const { existing } = props.skill
  const mine = new Map(existing?.files.map(f => [f.path, f.text]))
  const taken = props.skill.files.filter(f => !f.leftOut && f.text !== null)
  return [
    ...taken.map((f) => {
      const before = mine.get(f.path) ?? null
      return { path: f.path, size: f.size, before, after: f.text, word: !existing ? '' : before === null ? 'New file' : before === f.text ? 'Same as yours' : 'Differs from yours' }
    }),
    ...[...mine].filter(([path]) => !taken.some(f => f.path === path)).map(([path, before]) => ({ path, size: sizeOf(before), before, after: null, word: 'Only in yours' })),
  ]
})
const leftOut = computed(() => props.skill.files.filter(f => f.leftOut || f.text === null))

const picked = ref('')
const file = computed(() => files.value.find(f => f.path === picked.value) ?? files.value.find(f => f.before !== null && f.before !== f.after) ?? files.value[0])
type View = 'differs' | 'new' | 'yours'
const chosen = ref<View>('differs')
const views = computed((): (readonly [View, string])[] => file.value?.before == null ? [['new', 'New text']] : file.value.after === null ? [['yours', 'Your text']] : [['differs', 'What differs'], ['new', 'New text'], ['yours', 'Your text']])
const view = computed({ get: () => views.value.some(v => v[0] === chosen.value) ? chosen.value : views.value[0]![0], set: (v) => { chosen.value = v } })
const text = computed(() => (view.value === 'yours' ? file.value?.before : file.value?.after) ?? '')
const line = 'flex min-h-9 w-full items-center gap-2.5 px-3 text-left text-[13px] max-md:min-h-11'
</script>

<template>
  <div class="space-y-3" data-skill-texts>
    <ul class="max-h-[16rem] divide-y divide-border/60 overflow-y-auto rounded-md border" aria-label="Files of this skill">
      <li v-for="f in files" :key="f.path"><button type="button" :aria-pressed="file?.path === f.path" :data-file="f.path" :class="[line, 'outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', file?.path === f.path ? 'bg-foreground/[0.07]' : 'hover:bg-foreground/[0.035]']" @click="picked = f.path"><FileTextIcon class="size-3.5 shrink-0 text-muted-foreground" /><span class="data flex-1 truncate" :title="f.path">{{ f.path }}</span><span v-if="f.word" class="shrink-0 text-muted-foreground text-xs">{{ f.word }}</span><span class="data shrink-0 text-muted-foreground">{{ bytes(f.size) }}</span></button></li>
      <li v-for="f in leftOut" :key="f.path" :class="line" :data-left-out="f.path"><span class="size-3.5 shrink-0" /><span class="data flex-1 truncate" :title="f.path">{{ f.path }}</span><span class="shrink-0 text-muted-foreground text-xs">{{ f.text === null ? 'Not a text, left out' : 'Left out' }}</span><span class="data shrink-0 text-muted-foreground">{{ bytes(f.size) }}</span></li>
    </ul>
    <template v-if="file">
      <Segments v-if="views.length > 1" v-model="view" :options="views" label="Which text" />
      <p v-else-if="skill.existing" class="text-[13px] text-muted-foreground">{{ file.after === null ? 'The new text of the skill does not have this file.' : 'You do not have this file yet.' }}</p>
      <Differences v-if="view === 'differs'" :key="`differs ${file.path}`" :path="file.path" :before="file.before!" :after="file.after!" />
      <TextFile v-else :key="`${view} ${file.path}`" :path="file.path" :text="text" language="md" content-class="max-h-[70vh]" data-text />
    </template>
  </div>
</template>
