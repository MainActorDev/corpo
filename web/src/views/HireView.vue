<script setup lang="ts">
import type { AgentAnswer, AgentsAnswer, AgentUse, LimitsAnswer, ModelsAnswer, NewAgentAnswer, PluginsAnswer } from '../../../server/src/api-types.ts'
import type { AgentDraft, Wrong } from '../state/agents'
import { CopyIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { boundsOf, draftOfAgent, fieldsOfAgent, focusField, freeName, limitNames, limitsForAll, limitWord, touches, useKept } from '../state/agents'
import { announce } from '../state/announce'
import { get, problemOf, type Problem } from '../state/api'
import { changed, useAnswer } from '../state/live'
import { backupOptions, modelOptions } from '../state/models'
import { useSending } from '../state/sending'
import AgentFields from '../parts/agent/AgentFields.vue'
import Ask from '../parts/Ask.vue'
import Failed from '../parts/Failed.vue'
import Head from '../parts/Head.vue'
import Loading from '../parts/Loading.vue'
import Pick from '../parts/Pick.vue'
import PluginMark from '../parts/PluginMark.vue'
import RoleMark from '../parts/RoleMark.vue'
import HireSkills from '../parts/skill/HireSkills.vue'
import Tick from '../parts/Tick.vue'
import BackBar from '../shell/BackBar.vue'

useTitle('Hire an agent - Corpo')
const route = useRoute()
const router = useRouter()
const agents = useAnswer<AgentsAnswer>('/api/agents')
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
const models = useAnswer<ModelsAnswer>('/api/models')
const limits = useAnswer<LimitsAnswer>('/api/limits')
/** Every skill with its settings comes with any agent that can have skills. The Coordinator is the only one that cannot. */
const one = useAnswer<AgentAnswer>(() => { const a = agents.data?.agents.find(x => x.builtin !== 'coordinator'); return a ? `/api/agents/${a.id}` : null })
const answers = [agents, plugins, models, limits, one]
const ready = computed(() => agents.data && plugins.data && models.data && limits.data && one.data ? { skills: one.data.agent.skills, agents: agents.data, plugins: plugins.data.plugins.filter(p => p.kind === 'corpo' || p.ownTools.length), models: models.data, bounds: boundsOf(limits.data), everyone: limitsForAll(limits.data) } : null)
const problemOfPage = computed(() => answers.find(a => a.problem)?.problem ?? null)
const reload = () => { for (const a of answers) if (!a.data) a.reload() }

interface Values { draft: AgentDraft, modelId: string, backup: string, plugins: string[], /** By the id of the skill. */ skills: Record<string, AgentUse> }
/** `choice` is "template", "own" or the id of the agent that is copied. `from` is what the choice brought along. */
const kept = useKept<{ choice: string, from: Values, now: Values }>('hire')
// What was typed before there were skills has none.
if (kept.value && !kept.value.now.skills)
  kept.value.from.skills = kept.value.now.skills = {}
if (kept.value && !kept.value.now.backup)
  kept.value.from.backup = kept.value.now.backup = 'same'
const now = computed(() => kept.value!.now)
const typed = computed(() => !!kept.value && JSON.stringify(kept.value.from) !== JSON.stringify(kept.value.now))
const copies = computed(() => (ready.value?.agents.agents ?? []).filter(a => a.builtin !== 'coordinator' && a.builtin !== 'designer'))
const template = computed(() => ready.value!.agents.template)
const names = () => ready.value!.agents.agents.map(a => a.name)

const wrong = ref<Wrong | null>(null)
function begin(choice: string, values: () => Values) {
  kept.value = { choice, from: values(), now: values() }
  wrong.value = null
}
const plain = (draft: Partial<AgentDraft>): Values => ({ draft: { name: '', about: '', prompt: '', department: '', output: '32,000', limits: { ms: null, tokens: null, micros: null }, ...draft }, modelId: '', backup: 'same', plugins: [], skills: {} })
/** The copy that is being fetched, and why it did not come. */
const copying = ref('')
const copyProblem = shallowRef<Problem | null>(null)
async function start(choice: string) {
  copyProblem.value = null
  copying.value = ''
  if (choice === 'own')
    return begin(choice, () => plain({}))
  if (choice === 'template')
    return begin(choice, () => plain({ ...template.value, name: freeName(template.value.name, names()) }))
  copying.value = choice
  try {
    const { agent } = await get<AgentAnswer>(`/api/agents/${encodeURIComponent(choice)}`)
    // Something else was chosen while it was on its way.
    if (copying.value !== choice)
      return
    if (!agent.can.copy)
      return void (copyProblem.value = { ...problemOf(null), message: `The ${agent.name} cannot be copied.` })
    begin(choice, () => ({
      draft: { ...draftOfAgent(agent), name: freeName(agent.name, names()) },
      modelId: ready.value!.models.uses.find(u => u.agent.id === agent.id)?.choice ?? '', backup: agent.backup, plugins: agent.plugins.filter(p => p.allowed).map(p => p.id),
      skills: Object.fromEntries(agent.skills.filter(s => s.on).map(s => [s.id, { on: true, use: s.use, values: { ...s.values } }])),
    }))
    copying.value = ''
  }
  catch (e) {
    if (copying.value === choice)
      copyProblem.value = problemOf(e)
  }
}

/** The choice that waits for a yes, because something typed would be lost. */
const next = ref('')
/** Goes up when a choice was not made, so that the list shows again what is true. */
const again = ref(0)
function choose(choice: string) {
  if (!choice || choice === kept.value?.choice)
    return
  if (typed.value)
    next.value = choice
  else void start(choice)
}
function answer(yes: boolean) {
  if (yes)
    void start(next.value)
  next.value = ''
  again.value++
}

const page = ref<HTMLElement | null>(null)
const stop = watch(ready, async r => {
  if (!r)
    return
  void nextTick(() => stop())
  if (!kept.value)
    void start('template')
  const { from } = route.query
  if (typeof from === 'string') {
    choose(from)
    // Once is enough: a reload must not ask again.
    void router.replace('/company/hire')
  }
  await nextTick()
  if (document.activeElement === document.body)
    page.value?.querySelector<HTMLElement>('[data-choice][aria-pressed=true]')?.focus({ preventScroll: true })
}, { immediate: true })

/** Those it gets. One that was removed since it was ticked is not there any more. */
const skills = computed(() => ready.value!.skills.filter(s => now.value.skills[s.id]?.on))
/** The tools that everybody has come from an agent that is there. Those of the plugins are named by the plugins. */
const tools = computed(() => {
  const all = ready.value!.plugins
  const ofPlugins = all.flatMap(p => [...p.tools.map(t => t.name), ...p.ownTools.map(t => t.calledAs)])
  return [{ name: 'Built in', tools: (copies.value[0]?.tools ?? []).filter(t => !ofPlugins.includes(t) && t !== 'open_skill') }, ...skills.value.length ? [{ name: 'Skills', tools: ['open_skill'] }] : [], ...all.filter(p => now.value.plugins.includes(p.id)).map(p => ({ name: p.name, tools: [...p.tools, ...p.ownTools].map(t => t.name) }))]
})
const flip = (id: string) => { now.value.plugins = now.value.plugins.includes(id) ? now.value.plugins.filter(p => p !== id) : [...now.value.plugins, id] }
const reviewLimits = computed(() => limitNames.map(k => now.value.draft.limits[k] === null ? limitWord(k, ready.value!.everyone[k]) : k === 'ms' ? `${now.value.draft.limits[k]} min` : k === 'tokens' ? `${now.value.draft.limits[k]} tokens` : `$${now.value.draft.limits[k]}`).join(', '))

/** A backup that was removed since it was picked is not there any more. */
const backup = computed({
  get: () => now.value.backup === 'none' || ready.value!.models.models.some(m => m.id === now.value.backup) ? now.value.backup : 'same',
  set: v => { now.value.backup = v },
})
/** The server refuses one model as both, so it is said before. */
const twice = computed(() => {
  const { models: all, defaultModel } = ready.value!.models
  const m = all.find(x => x.id === backup.value)
  return m && m.id === (now.value.modelId || defaultModel) ? `It already thinks with ${m.name}, so that cannot be the backup too. Choose another model.` : ''
})

const fields = computed(() => fieldsOfAgent(now.value.draft, ready.value!.bounds))
const missing = computed(() => 'field' in fields.value ? fields.value : null)
watch(() => kept.value?.now, () => { wrong.value = null }, { deep: true })
async function say(w: Wrong) {
  wrong.value = w
  await nextTick()
  focusField(w.field)
}
const { busy, problem, send } = useSending('hire')
async function hire() {
  if (missing.value)
    return say(missing.value)
  if (twice.value)
    return page.value?.querySelector<HTMLElement>('[data-review-backup] select')?.focus()
  const { modelId, plugins: ids, draft } = now.value
  const made = await send<NewAgentAnswer>('/api/agents', { ...fields.value, modelId: modelId || null, backup: backup.value, plugins: ids, skills: skills.value.map(s => ({ skillId: s.id, use: now.value.skills[s.id]!.use, values: now.value.skills[s.id]!.values })) })
  if (!made) {
    if (problem.value?.code !== 'in_use')
      return
    const says = problem.value.message
    problem.value = null
    return say({ field: 'name', says })
  }
  const name = draft.name.trim()
  kept.value = null
  changed([...touches(made.agentId), '/api/skills'], made.asOf)
  announce(`${name} joined`)
  await router.push(`/company?joined=${made.agentId}`)
}
const option = 'flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'
const on = (yes: boolean, press = true) => yes ? 'bg-foreground/[0.07]' : press ? 'hover:bg-foreground/[0.035]' : ''
</script>

<template>
  <main ref="page" class="flex flex-col">
    <BackBar title="Hire an agent" back="/company" back-name="Back to Company" />
    <Loading v-if="!ready" class="flex-1" :problem="problemOfPage" @retry="reload" />
    <div v-else-if="kept" class="@container flex-1 overflow-y-auto" data-hire>
      <div class="grid @3xl:grid-cols-[minmax(0,1fr)_24rem] @3xl:min-h-full @5xl:grid-cols-[16rem_minmax(0,1fr)_27rem]">
        <section class="@5xl:border-r @max-5xl:col-span-full @max-5xl:border-b" data-name="Role">
          <h2 class="flex min-h-11 items-center px-4 font-semibold text-sm">Who do you need?</h2>
          <div class="divide-y divide-border/60 border-t @5xl:border-b @max-5xl:grid @max-5xl:grid-cols-3 @max-5xl:divide-x @max-5xl:divide-y-0 @max-2xl:grid-cols-1 @max-2xl:divide-x-0 @max-2xl:divide-y">
            <button type="button" data-choice="template" :aria-pressed="kept.choice === 'template'" :class="[option, on(kept.choice === 'template')]" @click="choose('template')"><RoleMark :name="template.name" class="size-7" /><span class="flex-1"><span class="block font-medium text-[13px]">{{ template.name }}</span><span class="block text-muted-foreground text-xs leading-4">{{ template.about }}</span></span></button>
            <button type="button" data-choice="own" :aria-pressed="kept.choice === 'own'" :class="[option, on(kept.choice === 'own')]" @click="choose('own')"><RoleMark name="+" class="size-7" /><span class="flex-1"><span class="block font-medium text-[13px]">Write your own</span><span class="block text-muted-foreground text-xs leading-4">Start with empty instructions.</span></span></button>
            <div :class="['px-4 py-2', on(!['template', 'own'].includes(kept.choice), false)]" data-choice-copy>
              <p class="flex items-center gap-3"><span class="flex size-7 shrink-0 items-center justify-center rounded-md border bg-card"><CopyIcon class="size-3.5" /></span><span class="font-medium text-[13px]">A copy of an agent</span></p>
              <Pick :key="`${again} ${kept.choice}`" class="mt-2" label="The agent to copy" :model-value="copies.some(a => a.id === kept!.choice) ? kept.choice : ''" :options="[['', 'Choose an agent'], ...copies.map(a => [a.id, a.name] as const)]" @update:model-value="choose" />
              <Failed class="mt-2" :problem="copyProblem" what="Not copied." @again="start(copying)" />
            </div>
          </div>
        </section>

        <div data-name="Job">
          <AgentFields v-model="kept.now.draft" :departments="ready.agents.departments" :bounds="ready.bounds" :everyone="ready.everyone" :wrong="wrong" folded />
          <section class="border-t" data-name="Plugins">
            <Head title="Plugins it may use" as="h3" :count="`${now.plugins.length} of ${ready.plugins.length}`" />
            <div class="grid border-t sm:grid-cols-2">
              <button v-for="p in ready.plugins" :key="p.id" type="button" role="checkbox" :aria-checked="now.plugins.includes(p.id)" :aria-label="p.name" class="flex min-h-10 items-center gap-2.5 border-border/60 border-b px-4 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:odd:border-r max-md:min-h-11" @click="flip(p.id)"><Tick :on="now.plugins.includes(p.id)" /><PluginMark :id="p.id" /><span class="shrink-0">{{ p.name }}</span><span class="truncate text-muted-foreground text-xs">{{ p.about }}</span></button>
            </div>
          </section>
          <HireSkills v-model="kept.now.skills" :skills="ready.skills" />
        </div>

        <aside class="@3xl:border-l @max-3xl:border-t" data-name="Review" data-review>
          <div class="flex items-center gap-3 px-4 py-3"><RoleMark :name="now.draft.name || '+'" class="size-10" /><div class="flex-1"><h3 class="truncate font-semibold text-lg leading-6 tracking-tight">{{ now.draft.name.trim() || 'Your new agent' }}</h3><p class="truncate text-[13px] text-muted-foreground">{{ now.draft.department.trim() ? `Joins ${now.draft.department.trim()}` : 'Joins without a department' }}</p></div><Button :disabled="busy" :aria-describedby="missing ? 'hire-missing' : undefined" data-hire-button @click="hire">Hire</Button></div>
          <p v-if="missing" id="hire-missing" class="px-4 pb-3 text-muted-foreground text-xs" data-missing>{{ missing.says }}</p>
          <Failed class="px-4 pb-3" :problem="problem" :busy="busy" what="Not hired. Your text is still here." @again="hire" />
          <dl class="border-t py-1.5 text-[13px]">
            <div class="flex min-h-9 items-center px-4 max-md:min-h-12"><dt class="w-24 shrink-0 text-muted-foreground">Model</dt><dd class="flex-1"><Pick v-if="ready.models.models.length" v-model="kept.now.modelId" label="Model" :options="modelOptions(ready.models)" /><span v-else data-no-models>None yet, so it cannot work. <RouterLink to="/settings/models" class="open tap inline-flex items-center">Open AI models</RouterLink></span></dd></div>
            <div v-if="ready.models.models.length" class="flex min-h-9 flex-wrap items-center px-4 max-md:min-h-12" data-review-backup><dt class="w-24 shrink-0 text-muted-foreground">Backup model</dt><dd class="flex-1"><Pick v-model="backup" label="Backup model" :options="backupOptions(ready.models, now.modelId, backup)" :aria-invalid="!!twice || undefined" :aria-describedby="twice ? 'hire-twice' : undefined" /></dd><p v-if="twice" id="hire-twice" role="alert" class="w-full py-1 text-[13px] text-bad [overflow-wrap:anywhere]">{{ twice }}</p></div>
            <div class="flex min-h-9 items-center px-4"><dt class="w-24 shrink-0 text-muted-foreground">Limits</dt><dd class="data [overflow-wrap:anywhere]" data-review-limits>{{ reviewLimits }}</dd></div>
            <div class="flex min-h-9 items-center px-4"><dt class="w-24 shrink-0 text-muted-foreground">Skills</dt><dd class="[overflow-wrap:anywhere]" data-review-skills>{{ skills.map(s => s.name).join(', ') || 'None' }}</dd></div>
          </dl>
          <Head class="border-t" title="Tools it will get" as="h3" :count="tools.flatMap(g => g.tools).length" />
          <div v-for="g in tools" :key="g.name" :data-tools-of="g.name"><p class="flex h-6 items-center bg-inset px-4 text-muted-foreground text-xs">{{ g.name }}</p><ul class="data py-0.5"><li v-for="t in g.tools" :key="t" class="flex min-h-7 items-center px-4">{{ t }}</li></ul></div>
          <p class="border-t px-4 py-3 text-muted-foreground text-xs">You can change everything on its profile later.</p>
        </aside>
      </div>
    </div>
    <Ask :open="!!next" title="Drop what you typed?" says="The other choice starts with its own text, so what you typed here is lost." yes="Drop it" no="Keep it" harm @update:open="answer(false)" @yes="answer(true)" />
  </main>
</template>
