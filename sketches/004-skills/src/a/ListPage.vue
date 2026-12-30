<script setup lang="ts">
import type { Skill } from '../skills'
import { AlertCircleIcon } from '@lucide/vue'
import Head from '@web/parts/Head.vue'
import RoleMark from '@web/parts/RoleMark.vue'
import { when } from '@web/state/format'
import { useRouter } from 'vue-router'
import CompanyBar from '../parts/CompanyBar.vue'
import FindSkill from '../parts/FindSkill.vue'
import FirstSkill from '../parts/FirstSkill.vue'
import NewButtons from '../parts/NewButtons.vue'
import { skillAt } from '../place'
import { nameOf } from '../server'
import { filesOf, nowOf, openedThisWeek, openedWord, problemOf, skills, usedBy, useFind } from '../skills'

/** Design A: the second tab of Company, one table. */
const router = useRouter()
const { text, found } = useFind()
const files = (s: Skill) => filesOf(s.name, nowOf(s)).length
const agentsWord = (n: number) => n === 0 ? 'No agent' : n === 1 ? '1 agent' : `${n} agents`
</script>

<template>
  <main class="flex flex-col">
    <CompanyBar tab="skills"><NewButtons v-if="skills.length" /></CompanyBar>
    <div class="flex-1 overflow-y-auto" data-skill-list>
      <FirstSkill v-if="!skills.length" />
      <template v-else>
        <Head title="Skills" :count="skills.length" class="max-md:py-1.5"><FindSkill v-model="text" class="w-56 max-md:w-44" /></Head>
        <table class="rows">
          <thead><tr><th>Skill</th><th class="max-md:hidden">Agents</th><th class="num max-lg:hidden">Files</th><th class="num max-md:hidden">Opened this week</th><th class="num max-lg:hidden">Last change</th></tr></thead>
          <tbody>
            <tr v-for="s in found" :key="s.id" class="h-14 cursor-pointer" :data-skill="s.name" @click="router.push(skillAt(s.name))">
              <td class="w-full max-w-0 py-1!">
                <span class="flex items-center gap-3"><RouterLink :to="skillAt(s.name)" class="open tap flex items-center font-medium" @click.stop><span class="truncate">{{ s.name }}</span></RouterLink><span v-if="problemOf(s)" class="flex shrink-0 items-center gap-1.5 text-xs" data-has-problem><AlertCircleIcon class="size-3.5 text-ask" />Problem in a file</span></span>
                <span class="block truncate text-muted-foreground text-xs">{{ nowOf(s).description }}</span>
                <span class="block text-muted-foreground text-xs md:hidden">{{ agentsWord(usedBy(s).length) }}, {{ openedWord(s.id) }}</span>
              </td>
              <td class="max-md:hidden"><span v-if="usedBy(s).length" class="flex items-center gap-1" :title="usedBy(s).map(nameOf).join(', ')"><RoleMark v-for="a in usedBy(s)" :key="a" :name="nameOf(a)" /><span class="sr-only">{{ usedBy(s).map(nameOf).join(', ') }}</span></span><span v-else class="text-muted-foreground">None</span></td>
              <td class="num data max-lg:hidden">{{ files(s) }}</td>
              <td class="num data max-md:hidden" data-opened>{{ openedThisWeek(s.id) }}</td>
              <td class="num data text-muted-foreground max-lg:hidden">{{ when(nowOf(s).at) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="!found.length" class="px-4 py-3 text-[13px] text-muted-foreground" role="status">No skill has "{{ text }}" in its name or description.</p>
      </template>
    </div>
  </main>
</template>
