<script setup lang="ts">
import type { PluginInfo, PluginsAnswer, PluginSchedulesData, ProjectsAnswer, SkillsAnswer } from '../../../../server/src/api-types.ts'
import { CheckCircleIcon, CircleDashedIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import Pick from '../../parts/Pick.vue'
import { useAnswer, useSignal } from '../../state/live'
import { pluginAt } from '../../state/plugin-at'
import { askForPlugin } from '../../state/plugin-changes'
import { scheduleAt } from '../../state/schedules'
import { listed } from '../../state/skills'

/** What is left after the install. Nothing is changed here: each line leads to the page where it is done, and is gone when it is. */
const props = defineProps<{ plugin: PluginInfo, plugins: PluginsAnswer }>()
const skills = useAnswer<SkillsAnswer>('/api/skills')
const projects = useAnswer<ProjectsAnswer>('/api/projects')

/** Schedules of agents that use a skill of this plugin. They are known only when the plugin may see them itself. */
const maySee = computed(() => props.plugin.data.some(d => d.id === 'schedules.read'))
const mine = shallowRef<PluginSchedulesData['schedules'] | null>(null)
let again: ReturnType<typeof setTimeout> | undefined
async function ask() {
  clearTimeout(again)
  if (!props.plugin.schedule || !maySee.value)
    return
  try { mine.value = ((await askForPlugin(props.plugin.id, { tool: 'my_schedules', args: {} })).result as PluginSchedulesData).schedules }
  catch { again = setTimeout(ask, 3000) }
}
void ask()
useSignal(`/api/plugins/${props.plugin.id}/data`, () => void ask())
onBeforeUnmount(() => clearTimeout(again))

const ready = computed(() => skills.data && projects.data && (!props.plugin.schedule || !maySee.value || mine.value))
const names = computed(() => props.plugin.skills.map(s => s.name))
const needs = computed(() => props.plugin.needs.filter(n => n.isThere))
const missingFor = (agent: string) => needs.value.filter(n => props.plugins.plugins.find(p => p.id === n.id)?.agents.some(a => a.id === agent && !a.allowed)).map(n => n.name)
/** The agent that is the furthest: first the most skills, then the fewest plugins that it still lacks. */
const writer = computed(() => {
  const list = skills.data?.skills.filter(s => props.plugin.skills.some(x => x.id === s.id)) ?? []
  const agents = new Map(list.flatMap(s => s.agents).map(a => [a.id, a.name]))
  return [...agents].map(([id, name]) => ({ id, name, skills: list.filter(s => s.agents.some(a => a.id === id)).length, missing: missingFor(id) })).sort((a, b) => b.skills - a.skills || a.missing.length - b.missing.length)[0]
})
const made = computed(() => mine.value?.find(s => s.state === 'on') ?? mine.value?.[0])

interface Todo { id: string, title: string, says: string, go?: string, to?: string, /** There is nothing to press here. */ isPlain?: boolean }
const todo = computed((): Todo[] => {
  const p = props.plugin
  const list: Todo[] = p.needs.filter(n => !n.isThere).map(n => ({ id: `need-${n.id}`, title: `Install ${n.name}`, says: n.reason, go: `Look at ${n.name}`, to: pluginAt(n.id) }))
  if (names.value.length && !writer.value)
    list.push({ id: 'skill', title: 'Give an agent the skill', says: `Open an agent, and switch on ${listed(names.value)} there.`, go: 'Open Company', to: '/company' })
  const lacks = writer.value ? writer.value.missing : needs.value.map(n => n.name)
  if (names.value.length && lacks.length)
    list.push(writer.value ? { id: 'access', title: 'Allow it the plugins that it needs', says: `${writer.value.name} has the skill. It may not use ${listed(lacks)} yet.`, go: `Open ${writer.value.name}`, to: `/company/${writer.value.id}` }
      : { id: 'access', title: 'Allow the agent the plugins that it needs', says: `On the page of the same agent, switch on ${listed(lacks)}.`, go: 'Open Company', to: '/company' })
  if (p.ownTools.length && p.run?.canRun === false)
    list.push({ id: 'docker', title: 'Get Docker ready', says: 'Its tools wait for it. The top of this page says what is missing.', isPlain: true })
  if (p.ownTools.length && !p.agents.some(a => a.allowed))
    list.push(writer.value ? { id: 'tools', title: 'Allow an agent to use its tools', says: `${writer.value.name} has the skill. Under Tools and plugins on its page, switch on ${p.name}.`, go: `Open ${writer.value.name}`, to: `/company/${writer.value.id}` }
      : { id: 'tools', title: 'Allow an agent to use its tools', says: `Open an agent, and switch on ${p.name} there, under Tools and plugins.`, go: 'Open Company', to: '/company' })
  if (p.schedule && !made.value)
    list.push({ id: 'schedule', title: 'Set up the schedule', says: `It belongs to a project, and what it makes lands there. You can change everything before you save it.${maySee.value ? '' : ' When you have a schedule for it already, this is done.'}` })
  else if (made.value && made.value.state !== 'on')
    list.push({ id: 'schedule-off', title: 'Switch on the schedule', says: `${made.value.title} in ${made.value.projectName} is ${made.value.state}.`, go: 'Open the schedule', to: scheduleAt(made.value.projectId, made.value.id) })
  return list
})
const COUNTS = ['Everything is done', 'One thing is left to do', 'Two things are left to do', 'Three things are left to do', 'Four things are left to do', 'Five things are left to do']
const title = computed(() => COUNTS[todo.value.length] ?? `${todo.value.length} things are left to do`)

const picked = ref('')
const project = computed({ get: () => picked.value || projects.data?.projects[0]?.id || '', set: v => { picked.value = v } })
const options = computed(() => projects.data?.projects.map(p => [p.id, p.name] as const) ?? [])
const form = computed(() => `/projects/${project.value}/schedules/new?from=${props.plugin.id}${writer.value ? `&agent=${writer.value.id}` : ''}`)
</script>

<template>
  <section v-if="ready" data-name="Left to do" :data-left="todo.length">
    <h3 tabindex="-1" class="flex min-h-11 items-center gap-2 px-4 font-semibold text-sm outline-none" data-todo-title><CheckCircleIcon v-if="!todo.length" class="size-4 shrink-0 text-ok" />{{ title }}</h3>
    <ol v-if="todo.length" class="divide-y divide-border/60 border-y">
      <li v-for="(t, i) in todo" :key="t.id" class="flex items-start gap-3 px-4 py-3 text-[13px]" :data-todo="t.id">
        <CircleDashedIcon class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not done yet" />
        <div class="flex-1"><p class="font-medium">{{ t.title }}</p><p class="mt-0.5 text-muted-foreground leading-5 [overflow-wrap:anywhere]">{{ t.says }}</p>
          <Button v-if="t.to" size="sm" :variant="i ? 'outline' : 'default'" class="mt-2 max-w-full" as-child><RouterLink :to="t.to" data-go><span class="truncate">{{ t.go }}</span></RouterLink></Button>
          <div v-else-if="!t.isPlain && options.length" class="mt-2 flex flex-wrap items-center gap-2"><span class="w-52 max-sm:w-full"><Pick v-model="project" label="Project of the schedule" :options="options" /></span><Button size="sm" :variant="i ? 'outline' : 'default'" class="h-8" as-child><RouterLink :to="form" data-go>Set it up</RouterLink></Button></div>
          <template v-else-if="!t.isPlain"><p class="mt-0.5 text-muted-foreground">There is no project yet.</p><Button size="sm" variant="outline" class="mt-2" as-child><RouterLink to="/projects/new" data-go>New project</RouterLink></Button></template>
        </div>
      </li>
    </ol>
    <p v-else-if="made" class="border-y px-4 py-3 text-[13px] text-muted-foreground [overflow-wrap:anywhere]" data-works><RouterLink :to="scheduleAt(made.projectId, made.id)" class="open tap inline-flex items-center text-foreground">{{ made.title }}</RouterLink> in {{ made.projectName }} is on.</p>
  </section>
</template>
