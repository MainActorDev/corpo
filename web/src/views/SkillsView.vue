<script setup lang="ts">
import type { SkillsAnswer } from '../../../server/src/api-types.ts'
import { AlertCircleIcon } from '@lucide/vue'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import CompanyBar from '../parts/CompanyBar.vue'
import Head from '../parts/Head.vue'
import Loading from '../parts/Loading.vue'
import RoleMark from '../parts/RoleMark.vue'
import FindSkill from '../parts/skill/FindSkill.vue'
import FirstSkill from '../parts/skill/FirstSkill.vue'
import NewButtons from '../parts/skill/NewButtons.vue'
import { when } from '../state/format'
import { useAnswer } from '../state/live'
import { agentsWord, openedWord } from '../state/skills'

/** The second tab of Company: every skill in one table. */
useTitle('Skills - Corpo')
const router = useRouter()
const answer = useAnswer<SkillsAnswer>('/api/skills')
const skills = computed(() => answer.data?.skills ?? [])
const text = ref('')
const found = computed(() => skills.value.filter(s => `${s.name} ${s.description}`.toLowerCase().includes(text.value.trim().toLowerCase())))
/** So many marks fit into the column. The names of all are in the title and for a screen reader. */
const MARKS = 4
const box = ref<HTMLElement | null>(null)
// After a removal the button that was used is gone, and the focus with it.
watch(() => !!answer.data, async () => {
  await nextTick()
  if (document.activeElement === document.body)
    box.value?.querySelector<HTMLElement>('[data-list-title]')?.focus({ preventScroll: true })
}, { immediate: true, flush: 'post' })
</script>

<template>
  <main class="flex flex-col">
    <CompanyBar tab="skills"><NewButtons v-if="skills.length" /></CompanyBar>
    <Loading v-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else ref="box" class="flex-1 overflow-y-auto" data-skill-list>
      <FirstSkill v-if="!skills.length" />
      <template v-else>
        <Head title="Skills" :count="skills.length" class="outline-none max-md:py-1.5" tabindex="-1" data-list-title><FindSkill v-model="text" class="w-56 max-md:w-44" /></Head>
        <table class="rows">
          <thead><tr><th>Skill</th><th class="max-md:hidden">Agents</th><th class="num max-lg:hidden">Files</th><th class="num max-md:hidden">Opened this week</th><th class="num max-lg:hidden">Last change</th></tr></thead>
          <tbody>
            <tr v-for="s in found" :key="s.id" class="h-14 cursor-pointer" :data-skill="s.name" @click="router.push(`/company/skills/${s.id}`)">
              <td class="w-full max-w-0 py-1!">
                <span class="flex items-center gap-3"><RouterLink :to="`/company/skills/${s.id}`" class="open tap flex items-center font-medium" @click.stop><span class="truncate">{{ s.name }}</span></RouterLink><span v-if="s.problem" class="flex shrink-0 items-center gap-1.5 text-xs" data-has-problem><AlertCircleIcon class="size-3.5 text-ask" />Problem in a file</span></span>
                <span class="block truncate text-muted-foreground text-xs">{{ s.description }}</span>
                <span class="block text-muted-foreground text-xs md:hidden">{{ agentsWord(s.agents.length) }}, {{ openedWord(s.openedThisWeek) }}</span>
              </td>
              <td class="max-md:hidden" data-used-by><span v-if="s.agents.length" class="flex items-center gap-1" :title="s.agents.map(a => a.name).join(', ')"><RoleMark v-for="a in s.agents.slice(0, MARKS)" :key="a.id" :name="a.name" /><span v-if="s.agents.length > MARKS" class="data text-muted-foreground" aria-hidden="true">+{{ s.agents.length - MARKS }}</span><span class="sr-only">{{ s.agents.map(a => a.name).join(', ') }}</span></span><span v-else class="text-muted-foreground">None</span></td>
              <td class="num data max-lg:hidden">{{ s.files }}</td>
              <td class="num data max-md:hidden" data-opened>{{ s.openedThisWeek }}</td>
              <td class="num data text-muted-foreground max-lg:hidden">{{ when(s.changedAt) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="!found.length" class="px-4 py-3 text-[13px] text-muted-foreground [overflow-wrap:anywhere]" role="status">No skill has "{{ text }}" in its name or description.</p>
      </template>
    </div>
  </main>
</template>
