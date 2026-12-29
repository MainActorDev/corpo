<script setup lang="ts">
import type { AgentId } from '../state'
import { CheckIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Suggestion } from '../elements/suggestion'
import AgentPortrait from '../parts/AgentPortrait.vue'
import { colourOf } from '../parts/looks'
import Stepper from '../parts/Stepper.vue'
import BackBar from '../shell/BackBar.vue'
import { agents, createProject, team } from '../state'

const router = useRouter()
const goal = ref('')
const name = ref('')
const limit = ref(15)
const who = ref<AgentId[]>(['pm'])
const ideas = ['Write a welcome mail for new users', 'Find why people leave the signup page', 'Make a one-minute product video']
/** The first words of the goal, until the owner types a name. */
const guess = computed(() => goal.value.trim().split(/\s+/).slice(0, 5).join(' ').replace(/[.,]$/, ''))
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
    <div class="flex-1 overflow-y-auto">
      <form class="mx-auto max-w-4xl px-4 pt-6 pb-16 md:px-8 md:pt-10" @submit.prevent="create">
        <h2 class="text-balance font-semibold text-3xl tracking-tight md:text-4xl">What should be done at the end?</h2>
        <div class="mt-6 rounded-2xl bg-muted p-2" data-name="Goal">
          <Textarea v-model="goal" class="min-h-32 rounded-xl border-0 bg-background px-5 py-4 text-lg leading-relaxed shadow-sm md:text-lg" placeholder="Say it like you would to a colleague" aria-label="Goal" />
          <div class="flex flex-wrap gap-2 px-2 pt-3 pb-2"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" class="bg-background" @click="goal = i" /></div>
        </div>

        <section class="mt-10" data-name="Agents">
          <h3 class="font-semibold text-xl tracking-tight">Who works on it?</h3>
          <div class="mt-4 flex flex-wrap gap-3 max-sm:grid max-sm:grid-cols-3">
            <button v-for="a in team" :key="a" type="button" role="checkbox" :aria-checked="who.includes(a)" :aria-label="agents[a]!.name" :data-pick-agent="a" class="group/pick w-34 text-left outline-none max-sm:w-auto" @click="flip(a)">
              <span :class="['relative flex h-34 items-end justify-center overflow-hidden rounded-xl transition-opacity group-focus-visible/pick:ring-[3px] group-focus-visible/pick:ring-ring max-sm:h-28', !who.includes(a) && 'opacity-40 group-hover/pick:opacity-70']" :style="{ background: colourOf(a) }"><AgentPortrait :agent="a" bust class="h-auto w-[104%] shrink-0" /><span v-if="who.includes(a)" class="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-[#1c1714] text-white"><CheckIcon class="size-3.5" :stroke-width="3" /></span></span>
              <span :class="['mt-2 block text-sm leading-tight', who.includes(a) ? 'font-medium' : 'text-muted-foreground']">{{ agents[a]!.name }}</span>
            </button>
          </div>
        </section>

        <section class="mt-10 flex flex-wrap items-end gap-x-12 gap-y-6" data-name="Limit and name">
          <div><p class="font-medium text-sm">Time limit for each task</p><Stepper v-model="limit" label="Time limit for each task" class="mt-2.5" /></div>
          <div class="w-80 max-sm:w-full"><Label for="pname">Short name</Label><Input id="pname" v-model="name" class="mt-2 h-10 max-md:h-11" :placeholder="guess || 'Made from the goal'" /></div>
        </section>
        <div class="mt-10 flex flex-wrap items-center gap-4 border-t pt-6"><Button type="submit" size="lg" class="max-sm:w-full" data-go="project-empty" :disabled="!!missing">Create project</Button><p class="text-muted-foreground text-sm">{{ missing || 'Nothing starts until you say so in the chat.' }}</p></div>
      </form>
    </div>
  </main>
</template>
