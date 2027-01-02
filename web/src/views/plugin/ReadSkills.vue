<script setup lang="ts">
import type { CataloguePlugin, PackageSkillsAnswer, PluginSkillCheck } from '../../../../server/src/api-types.ts'
import { ChevronRightIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import Head from '../../parts/Head.vue'
import Loading from '../../parts/Loading.vue'
import { useAnswer } from '../../state/live'
import SkillTexts from './SkillTexts.vue'

/** The skills of a package that waits, each with its whole text. They are asked for when the first one is opened. */
const props = defineProps<{ plugin: CataloguePlugin, word: (s: PluginSkillCheck) => string }>()
const emit = defineEmits<{ reload: [] }>()
const open = ref<string[]>([])
const toggle = (name: string) => { open.value = open.value.includes(name) ? open.value.filter(n => n !== name) : [...open.value, name] }
const answer = useAnswer<PackageSkillsAnswer>(() => open.value.length ? `/api/packages/${props.plugin.id}/skills` : null)

/** The texts are of exactly the package on this page, and next to the version of his own that stands here. */
const fits = computed(() => answer.data?.checksum === props.plugin.checksum && answer.data.skills.every(s => s.existing?.version === props.plugin.skills.find(x => x.name === s.name)?.existing?.version))
const textOf = (name: string) => fits.value ? answer.data?.skills.find(s => s.name === name) : undefined
let again: ReturnType<typeof setTimeout> | undefined
watch([() => answer.data, () => props.plugin], () => {
  clearTimeout(again)
  if (answer.data && !fits.value)
    again = setTimeout(() => { answer.reload(); emit('reload') }, 500)
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(again))
</script>

<template>
  <section class="border-b" data-name="Skills">
    <Head as="h3" title="Read its skills" :count="plugin.skills.length" note="An agent follows this text" />
    <ul class="divide-y divide-border/60 border-t">
      <li v-for="s in plugin.skills" :key="s.name" class="px-4 py-2.5 text-[13px]" :data-skill="s.will" :data-skill-name="s.name">
        <div class="flex flex-wrap items-start gap-x-4 gap-y-2"><div class="min-w-56 flex-1 [overflow-wrap:anywhere]"><p class="font-medium">{{ s.name }}</p><p class="text-muted-foreground text-xs leading-5">{{ s.description }}</p><p class="text-xs leading-5">{{ word(s) }} <RouterLink v-if="s.existing" :to="`/company/skills/${s.existing.id}`" class="open tap inline-flex items-center">Open yours</RouterLink></p></div>
          <Button size="sm" variant="outline" :aria-expanded="open.includes(s.name)" :aria-label="`${open.includes(s.name) ? 'Close' : 'Read'} the text of ${s.name}`" data-read @click="toggle(s.name)"><ChevronRightIcon :class="['size-3.5 transition-transform', open.includes(s.name) && 'rotate-90']" />{{ open.includes(s.name) ? 'Close' : s.existing && s.will !== 'same' ? 'Read and compare' : 'Read the text' }}</Button></div>
        <div v-if="open.includes(s.name)" class="mt-3">
          <SkillTexts v-if="textOf(s.name)" :skill="textOf(s.name)!" />
          <Loading v-else-if="!answer.data || answer.problem" class="px-0! py-0!" :problem="answer.problem" @retry="answer.reload" />
          <p v-else role="status" class="text-muted-foreground" data-texts-again>The plugin has changed, so its texts are loaded again.</p>
        </div>
      </li>
    </ul>
  </section>
</template>
