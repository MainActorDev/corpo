<script setup lang="ts">
import type { AgentId } from '../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Suggestion } from '../elements/suggestion'
import RoleMark from '../parts/RoleMark.vue'
import Stepper from '../parts/Stepper.vue'
import BackBar from '../shell/BackBar.vue'
import TextFile from '../parts/TextFile.vue'
import Tick from '../parts/Tick.vue'
import { agents, createProject, model, team } from '../state'

const router = useRouter()
const goal = ref('')
const name = ref('')
const limit = ref(15)
const who = ref<AgentId[]>(['pm'])
const ideas = ['Write a welcome mail for new users', 'Find why people leave the signup page', 'Make a one-minute product video']
/** The first words of the goal, until the owner types a name. */
const guess = computed(() => goal.value.trim().split(/\s+/).slice(0, 5).join(' ').replace(/[.,]$/, ''))
const slug = computed(() => (name.value.trim() || guess.value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'new-project')
/** The project file, written from the choices on this page. */
const file = computed(() => [`name: ${name.value.trim() || guess.value || '...'}`, `goal: ${goal.value.trim() || '...'}`, `model: ${model.id}`, `limit: ${limit.value} min a task`, '', '# Agents', ...team.filter(a => who.value.includes(a)).map(a => `- ${agents[a]!.name.toLowerCase().replace(/ /g, '-')}`), '', '# Ask first', '- before it sends anything outside', '- before it puts a page online'].join('\n'))
const flip = (a: AgentId) => who.value = who.value.includes(a) ? who.value.filter(x => x !== a) : [...who.value, a]
const missing = computed(() => !goal.value.trim() ? 'Write the goal first' : !who.value.length ? 'Choose at least one agent' : '')
function create() {
  if (missing.value)
    return
  router.push(`/projects/${createProject(name.value.trim() || guess.value, goal.value.trim(), team.filter(a => who.value.includes(a)), limit.value)}`)
}
</script>

<template>
  <main class="flex flex-col" data-name="New project">
    <BackBar title="New project" back="/projects/landing" back-name="Back to projects" />
    <div class="@container flex-1 overflow-y-auto">
      <form class="grid @4xl:min-h-full @4xl:grid-cols-[minmax(0,1fr)_27rem]" @submit.prevent="create">
        <div>
          <section class="px-4 pt-4 pb-4" data-name="Goal">
            <h2 class="font-semibold text-lg tracking-tight">What should be done at the end?</h2>
            <Textarea v-model="goal" class="mt-3 min-h-28 text-sm max-md:text-base" placeholder="Say it like you would to a colleague" aria-label="Goal" />
            <div class="mt-2.5 flex flex-wrap gap-1.5"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" @click="goal = i" /></div>
          </section>
          <section class="border-t" data-name="Agents">
            <h3 class="flex min-h-10 items-center px-4 font-medium text-[13px]">Who works on it?<span class="data ml-2 font-normal text-muted-foreground">{{ who.length }} of {{ team.length }}</span></h3>
            <ul class="divide-y divide-border/60 border-y">
              <li v-for="a in team" :key="a"><button type="button" role="checkbox" :aria-checked="who.includes(a)" :aria-label="agents[a]!.name" :data-pick-agent="a" class="flex min-h-11 w-full items-center gap-3 px-4 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" @click="flip(a)"><Tick :on="who.includes(a)" /><RoleMark :agent="a" class="size-6" /><span class="w-40 shrink-0 font-medium">{{ agents[a]!.name }}</span><span class="flex-1 truncate text-muted-foreground max-md:hidden">{{ agents[a]!.line }}</span><span class="text-muted-foreground text-xs max-md:ml-auto">{{ agents[a]!.dept }}</span></button></li>
            </ul>
          </section>
          <section class="divide-y divide-border/60 border-b text-[13px]" data-name="Limit and name">
            <div class="flex min-h-11 items-center justify-between gap-4 px-4"><span>Time limit for each task</span><Stepper v-model="limit" label="Time limit for each task" /></div>
            <div class="flex min-h-11 items-center justify-between gap-4 px-4 max-md:py-1.5"><Label for="pname" class="shrink-0 font-normal text-[13px]">Short name</Label><Input id="pname" v-model="name" class="w-80" :placeholder="guess || 'Made from the goal'" /></div>
          </section>
          <div class="flex flex-wrap items-center gap-3 px-4 py-4"><Button type="submit" size="lg" class="max-sm:w-full" data-go="project-empty" :disabled="!!missing">Create project</Button><p class="text-[13px] text-muted-foreground">{{ missing || 'Nothing starts until you say so in the chat.' }}</p></div>
        </div>
        <aside class="bg-inset p-4 @4xl:border-l max-@4xl:border-t" data-name="Project file"><TextFile :path="`projects/${slug}/project.yaml`" :text="file" /><p class="mt-2.5 text-muted-foreground text-xs leading-4">Every agent on the project reads this file first.</p></aside>
      </form>
    </div>
  </main>
</template>
