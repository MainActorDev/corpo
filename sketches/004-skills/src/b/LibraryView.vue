<script setup lang="ts">
import { ChevronRightIcon } from '@lucide/vue'
import NotFound from '@web/parts/NotFound.vue'
import BackBar from '@web/shell/BackBar.vue'
import { atLeast, phone } from '@web/size'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AgentsPart from '../parts/AgentsPart.vue'
import Editor from '../parts/Editor.vue'
import FilesPart from '../parts/FilesPart.vue'
import FirstSkill from '../parts/FirstSkill.vue'
import ImportCheck from '../parts/ImportCheck.vue'
import ImportChoose from '../parts/ImportChoose.vue'
import NewButtons from '../parts/NewButtons.vue'
import Notices from '../parts/Notices.vue'
import SkillActions from '../parts/SkillActions.vue'
import VersionsPart from '../parts/VersionsPart.vue'
import { skillAt } from '../place'
import { byName, filesOf, nowOf, openedWord, skills, usedBy } from '../skills'
import SkillList from './SkillList.vue'

/** Design B: one work space. The list stays, and everything happens beside it. On a phone it is one step after the other. */
const props = defineProps<{ skill?: string, part?: string }>()
const route = useRoute()
/** Room for all three columns. Below it the agents take the place of the text. */
const wide = atLeast(1200)
const s = computed(() => props.skill ? byName(props.skill) : phone.value ? undefined : skills[0])
const mode = computed(() => props.skill === 'new' ? 'new' : props.skill === 'import' ? route.query.check ? 'check' : 'choose' : !skills.length ? 'first' : !s.value ? props.skill ? 'missing' : 'list' : route.query.edit === '1' ? 'edit' : 'skill')
const agentsOnly = computed(() => !wide.value && !!props.part)
const listShown = computed(() => skills.length > 0 && (!phone.value || mode.value === 'list'))
/** Where the way back leads on a phone, and from the agents in the middle size. */
const bar = computed((): { title: string, back?: string, name?: string } => {
  const all = { back: '/skills', name: 'Back to the skills' }
  if (mode.value === 'check') return { title: 'Read it before you save', back: '/skills/import', name: 'Choose something else' }
  if (mode.value === 'edit') return { title: `Change ${s.value!.name}`, back: skillAt(s.value!.name), name: 'Back to the skill' }
  if (mode.value === 'new') return { title: 'Write a skill', ...all }
  if (mode.value === 'choose') return { title: 'Import a skill', ...all }
  if (phone.value && s.value) return agentsOnly.value ? { title: s.value.name, back: skillAt(s.value.name), name: 'Back to the text' } : { title: s.value.name, ...all }
  return { title: 'Skills' }
})
const files = computed(() => s.value ? filesOf(s.value.name, nowOf(s.value)) : [])
const opened = computed(() => { const w = s.value ? openedWord(s.value.id) : ''; return w.charAt(0).toUpperCase() + w.slice(1) })
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="bar.title" :back="bar.back" :back-name="bar.name"><NewButtons v-if="skills.length && (mode === 'list' || !phone && ['skill', 'missing'].includes(mode))" /></BackBar>
    <div class="flex min-h-0 flex-1" data-library>
      <SkillList v-if="listShown" :current="s?.id" :class="phone ? 'flex-1' : 'w-64 shrink-0 border-r'" />
      <div v-if="mode === 'first'" class="flex-1 overflow-y-auto"><FirstSkill /></div>
      <Editor v-else-if="mode === 'new' || mode === 'edit'" :key="s?.id ?? 'new'" :skill="mode === 'edit' ? s : undefined" class="flex-1" />
      <ImportChoose v-else-if="mode === 'choose'" class="flex-1" />
      <ImportCheck v-else-if="mode === 'check'" class="flex-1" />
      <NotFound v-else-if="mode === 'missing'" class="flex-1" what="There is no such skill." to="/skills" back="Open the skills" />
      <template v-else-if="s">
        <div v-if="!agentsOnly" :key="s.id" class="flex-1 overflow-y-auto" data-skill-text>
          <header class="flex flex-wrap items-start gap-x-4 gap-y-2 border-b px-4 py-3"><div class="min-w-48 flex-1 [overflow-wrap:anywhere]"><h2 class="font-semibold text-lg leading-6 tracking-tight">{{ s.name }}</h2><p class="text-[13px] text-muted-foreground leading-5">{{ nowOf(s).description }}</p></div><SkillActions :skill="s" /></header>
          <Notices :skill="s" />
          <RouterLink v-if="!wide" :to="`${skillAt(s.name)}/agents`" class="flex min-h-11 items-center gap-3 border-b px-4 text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" data-to-agents><span class="flex-1 font-medium">Agents, settings and versions</span><span class="text-muted-foreground">{{ usedBy(s).length ? `${usedBy(s).length} ${usedBy(s).length === 1 ? 'agent' : 'agents'}` : 'No agent' }}</span><ChevronRightIcon class="size-3.5 text-muted-foreground" /></RouterLink>
          <FilesPart :files="files" />
        </div>
        <aside v-if="wide || agentsOnly" :key="`${s.id} agents`" :class="['overflow-y-auto', wide ? 'w-88 shrink-0 border-l' : 'flex-1']" aria-label="Agents and versions" data-skill-agents>
          <div v-if="agentsOnly && !phone" class="border-b px-4 py-2.5 text-[13px]"><RouterLink :to="skillAt(s.name)" class="open tap inline-flex items-center">Back to the text of {{ s.name }}</RouterLink></div>
          <AgentsPart :skill="s" unfolded />
          <p class="border-t px-4 py-2.5 text-[13px] text-muted-foreground" data-opened>{{ opened }}</p>
          <VersionsPart :skill="s" class="border-t" />
        </aside>
      </template>
    </div>
  </main>
</template>
