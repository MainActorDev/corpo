<script setup lang="ts">
import type { PluginsAnswer } from '../../../../server/src/api-types.ts'
import type { CataloguePlugin } from '../missing'
import { CheckCircleIcon, CircleDashedIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import Pick from '@web/parts/Pick.vue'
import { money, when } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { listed } from '@web/state/skills'
import { computed, ref } from 'vue'
import { newScheduleAt, scheduleAt } from '../place'
import { useNews } from '../state'

/** What is left after the install. Nothing is changed here: each line leads to the page where it is done, and has a tick when it is. */
const props = defineProps<{ plugin: CataloguePlugin }>()
const { writers, all, makesBriefs, projects, ready } = useNews()
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
const missingFor = (id: string) => props.plugin.needs.filter(n => !plugins.data?.plugins.find(p => p.id === n.id)?.agents.find(a => a.id === id)?.allowed).map(n => n.name)
/** The agent that is the furthest. */
const writer = computed(() => writers.value.map(a => ({ ...a, missing: missingFor(a.id) })).sort((a, b) => a.missing.length - b.missing.length)[0])
const mine = computed(() => all.value.filter(x => makesBriefs(x.schedule)))
const made = computed(() => mine.value.find(x => x.schedule.on) ?? mine.value[0])
const agentDone = computed(() => !!writer.value && !writer.value.missing.length)
const clockDone = computed(() => !!made.value?.schedule.on)
const left = computed(() => Number(!agentDone.value) + Number(!clockDone.value))
const picked = ref('')
const project = computed({ get: () => picked.value || projects.data?.projects[0]?.id || '', set: v => { picked.value = v } })
const options = computed(() => projects.data?.projects.map(p => [p.id, p.name] as const) ?? [])
const item = 'flex items-start gap-3 px-4 py-3 text-[13px]'
const dim = 'mt-0.5 text-muted-foreground leading-5 [overflow-wrap:anywhere]'
</script>

<template>
  <section v-if="ready && plugins.data" data-name="Left to do" :data-left="left">
    <h3 tabindex="-1" class="flex min-h-11 items-center px-4 font-semibold text-sm outline-none" data-todo-title>{{ left === 0 ? 'Everything is done' : left === 1 ? 'One thing is left to do' : 'Two things are left to do' }}</h3>
    <ol class="divide-y divide-border/60 border-y">
      <li :class="item" data-todo="agent" :data-done="agentDone || undefined">
        <CheckCircleIcon v-if="agentDone" class="mt-0.5 size-4 shrink-0 text-ok" aria-label="Done" /><CircleDashedIcon v-else class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not done yet" />
        <div class="flex-1"><p class="font-medium">Choose the agent</p>
          <p v-if="agentDone" :class="dim"><RouterLink :to="`/company/${writer!.id}`" class="open tap inline-flex items-center text-foreground">{{ writer!.name }}</RouterLink> has the skill and may use {{ listed(plugin.needs.map(n => n.name)) }}.</p>
          <template v-else-if="writer"><p :class="dim">{{ writer.name }} has the skill. It may not use {{ listed(writer.missing) }} yet.</p><Button size="sm" class="mt-2" as-child><RouterLink :to="`/company/${writer.id}`" data-go>Open {{ writer.name }}</RouterLink></Button></template>
          <template v-else><p :class="dim">Open an agent, add the skill {{ plugin.skills[0]!.name }}, and switch on {{ listed(plugin.needs.map(n => n.name)) }}.</p><Button size="sm" class="mt-2" as-child><RouterLink to="/company" data-go>Open Company</RouterLink></Button></template>
        </div>
      </li>
      <li :class="item" data-todo="schedule" :data-done="clockDone || undefined">
        <CheckCircleIcon v-if="clockDone" class="mt-0.5 size-4 shrink-0 text-ok" aria-label="Done" /><CircleDashedIcon v-else class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not done yet" />
        <div class="flex-1"><p class="font-medium">Switch on the schedule</p>
          <template v-if="made"><p v-if="clockDone" :class="dim"><RouterLink :to="scheduleAt(made.project.id, made.schedule.id)" class="open tap inline-flex items-center text-foreground">{{ made.schedule.title }}</RouterLink> in {{ made.project.name }}<template v-if="made.schedule.nextAt">, next start <span class="data">{{ when(made.schedule.nextAt) }}</span></template>.</p>
            <template v-else><p :class="dim">{{ made.schedule.title }} in {{ made.project.name }} is {{ made.schedule.paused ? 'paused' : 'off' }}.<template v-if="made.schedule.forecast.highestMicros !== null"> It costs at most {{ money(made.schedule.forecast.highestMicros) }} a month.</template></p><Button size="sm" :variant="agentDone ? 'default' : 'outline'" class="mt-2" as-child><RouterLink :to="scheduleAt(made.project.id, made.schedule.id)" data-go>Open the schedule</RouterLink></Button></template></template>
          <template v-else-if="options.length"><p :class="dim">It belongs to a project, and the briefs land there. You can change everything before you save it.</p><div class="mt-2 flex flex-wrap items-center gap-2"><span class="w-52 max-sm:w-full"><Pick v-model="project" label="Project of the schedule" :options="options" /></span><Button size="sm" :variant="agentDone ? 'default' : 'outline'" class="h-8" as-child><RouterLink :to="newScheduleAt(project, plugin.id)" data-go>Set it up</RouterLink></Button></div></template>
          <template v-else><p :class="dim">It belongs to a project, and there is none yet.</p><Button size="sm" variant="outline" class="mt-2" as-child><RouterLink to="/projects/new" data-go>New project</RouterLink></Button></template>
        </div>
      </li>
    </ol>
  </section>
</template>
