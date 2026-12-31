<script setup lang="ts">
import type { SkillAnswer } from '../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import Loading from '../parts/Loading.vue'
import NotFound from '../parts/NotFound.vue'
import AgentsPart from '../parts/skill/AgentsPart.vue'
import Editor from '../parts/skill/Editor.vue'
import FilesPart from '../parts/skill/FilesPart.vue'
import NeedsNote from '../parts/skill/NeedsNote.vue'
import SettingsPart from '../parts/skill/SettingsPart.vue'
import SkillActions from '../parts/skill/SkillActions.vue'
import VersionsPart from '../parts/skill/VersionsPart.vue'
import BackBar from '../shell/BackBar.vue'
import { useAnswer } from '../state/live'

/** A skill is a page, built like the profile of an agent. `?edit=1` is the same page with the form. */
const props = defineProps<{ skill: string }>()
const route = useRoute()
const answer = useAnswer<SkillAnswer>(() => `/api/skills/${encodeURIComponent(props.skill)}`)
const s = computed(() => answer.data?.skill)
const editing = computed(() => route.query.edit === '1')
/** Also when somebody removed it while this page was open. A form stays, so that nothing typed is lost with it. */
const missing = computed(() => (answer.problem?.code === 'not_found' || answer.problem?.code === 'bad_input') && !(editing.value && s.value))
const name = computed(() => missing.value ? undefined : s.value?.name)
const here = computed(() => `/company/skills/${props.skill}`)
useTitle(() => `${name.value ?? 'Skill'} - Corpo`)
const facts = computed(() => s.value ? [['Version', s.value.version], ['Agents', s.value.agents.filter(a => a.on).length], ['Opened this week', s.value.openedThisWeek]] : [])
/** What the last save had to say. It goes with the next page. */
const note = computed(() => { void route.fullPath; return String((history.state as { note?: string } | null)?.note ?? '') })

const box = ref<HTMLElement | null>(null)
let edited = false
watch(editing, on => { if (on) edited = true }, { immediate: true, flush: 'sync' })
// After the form its buttons are gone, and the focus with them. A page that was just opened starts at its name.
watch(() => !!s.value && !missing.value && !editing.value, async shown => {
  if (!shown)
    return
  const to = edited ? '[data-edit]' : 'h2'
  edited = false
  await nextTick()
  if (document.activeElement === document.body)
    box.value?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true })
}, { immediate: true, flush: 'post' })
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="name ? editing ? `Change ${name}` : name : 'Skill'" :back="name && editing ? here : '/company/skills'" :back-name="name && editing ? 'Back to the skill' : 'Back to the skills'" />
    <NotFound v-if="missing" what="There is no such skill." to="/company/skills" back="Open the skills" />
    <Loading v-else-if="!s || !answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <Editor v-else-if="editing" :key="s.id" :skill="s" class="min-h-0 flex-1" @reload="answer.reload" />
    <div v-else :key="`page ${s.id}`" ref="box" class="@container flex-1 overflow-y-auto" data-skill-page>
      <p v-if="note" role="status" class="border-b bg-inset px-4 py-2 text-[13px]" data-note>{{ note }}</p>
      <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3">
        <div class="min-w-48 flex-1 [overflow-wrap:anywhere]"><h2 tabindex="-1" class="font-semibold text-lg leading-6 tracking-tight outline-none">{{ s.name }}</h2><p class="max-w-2xl text-[13px] text-muted-foreground leading-5">{{ s.description }}</p></div>
        <dl class="flex items-stretch divide-x max-md:order-last max-md:w-full" aria-label="Its numbers"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 max-md:flex-1 max-md:px-2.5"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[15px]!" :data-fact="k">{{ v }}</dd></div></dl>
        <SkillActions :skill="s" />
      </header>
      <section v-if="s.problem" class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-ask/[0.06] px-4 py-3" data-problem><div class="min-w-56 flex-1"><h3 class="font-semibold text-sm">Its settings cannot be read</h3><p class="mt-0.5 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{{ s.problem }} Agents get the text, but no settings.</p></div><Button size="sm" as-child><RouterLink :to="`${here}?edit=1`">Fix the file</RouterLink></Button></section>
      <NeedsNote v-if="s.needs.length" :needs="s.needs" />
      <div class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="@4xl:border-r"><FilesPart :files="s.allFiles" /></div>
        <aside class="divide-y max-@4xl:border-t"><SettingsPart :skill="s" /><AgentsPart :answer="answer.data" /><VersionsPart :skill="s" @reload="answer.reload" /></aside>
      </div>
    </div>
  </main>
</template>
