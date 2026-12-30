<script setup lang="ts">
import NotFound from '@web/parts/NotFound.vue'
import BackBar from '@web/shell/BackBar.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AgentsPart from '../parts/AgentsPart.vue'
import Editor from '../parts/Editor.vue'
import FilesPart from '../parts/FilesPart.vue'
import FormPart from '../parts/FormPart.vue'
import Notices from '../parts/Notices.vue'
import SkillActions from '../parts/SkillActions.vue'
import VersionsPart from '../parts/VersionsPart.vue'
import { skillAt } from '../place'
import { byName, filesOf, nowOf, openedThisWeek, usedBy } from '../skills'

/** Design A: a skill is a page, built like the profile of an agent. */
const props = defineProps<{ skill: string }>()
const route = useRoute()
const s = computed(() => byName(props.skill))
const files = computed(() => s.value ? filesOf(s.value.name, nowOf(s.value)) : [])
const facts = computed(() => s.value ? [['Version', nowOf(s.value).nr], ['Agents', usedBy(s.value).length], ['Opened this week', openedThisWeek(s.value.id)]] : [])
const editing = computed(() => route.query.edit === '1')
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="s ? editing ? `Change ${s.name}` : s.name : 'Skill'" :back="s && editing ? skillAt(s.name) : '/company/skills'" :back-name="s && editing ? 'Back to the skill' : 'Back to the skills'" />
    <NotFound v-if="!s" what="There is no such skill." to="/company/skills" back="Open the skills" />
    <Editor v-else-if="editing" :key="s.id" :skill="s" class="min-h-0 flex-1" />
    <div v-else class="@container flex-1 overflow-y-auto" data-skill-page>
      <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3">
        <div class="min-w-48 flex-1 [overflow-wrap:anywhere]"><h2 class="font-semibold text-lg leading-6 tracking-tight">{{ s.name }}</h2><p class="max-w-2xl text-[13px] text-muted-foreground leading-5">{{ nowOf(s).description }}</p></div>
        <dl class="flex items-stretch divide-x max-md:order-last max-md:w-full" aria-label="Its numbers"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 max-md:flex-1 max-md:px-2.5"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[15px]!" :data-fact="k">{{ v }}</dd></div></dl>
        <SkillActions :skill="s" />
      </header>
      <Notices :skill="s" />
      <div class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="@4xl:border-r"><FilesPart :key="s.id" rows :files="files" /></div>
        <aside class="divide-y max-@4xl:border-t"><FormPart :skill="s" /><AgentsPart :skill="s" /><VersionsPart :skill="s" /></aside>
      </div>
    </div>
  </main>
</template>
