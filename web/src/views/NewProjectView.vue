<script setup lang="ts">
import type { NewProjectAnswer, PluginsAnswer } from '../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { useTitle } from '@vueuse/core'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { changed, useAnswer } from '../state/live'
import { useSending, useTyped } from '../state/sending'
import { Suggestion } from '../elements/suggestion'
import Failed from '../parts/Failed.vue'
import RoleMark from '../parts/RoleMark.vue'
import BackBar from '../shell/BackBar.vue'

useTitle('New project - Corpo')
const router = useRouter()
const goal = useTyped('new-project:goal')
const name = useTyped('new-project:name')
/** The list with a line about each agent. Every project has all of them. */
const agents = useAnswer<PluginsAnswer>('/api/plugins')
const team = computed(() => agents.data?.plugins[0]?.agents ?? [])
const ideas = ['Compare three ways to do something', 'Find facts and write them down with links', 'Turn a wish into a short brief']
/** The first words of the goal, until the owner types a name. */
const guess = computed(() => goal.value.trim().split(/\s+/).slice(0, 5).join(' ').replace(/[.,]$/, '').slice(0, 100))
const missing = computed(() => goal.value.trim() ? '' : 'Write the goal first')
const { busy, problem, send } = useSending('new-project')
const form = ref<HTMLElement | null>(null)
onMounted(() => form.value?.querySelector('textarea')?.focus())

async function create() {
  if (missing.value)
    return
  const made = await send<NewProjectAnswer>('/api/projects', { name: name.value.trim() || guess.value, goal: goal.value.trim() })
  if (!made)
    return
  goal.value = ''
  name.value = ''
  changed(['/api/projects'], made.asOf)
  await router.push({ path: `/projects/${made.projectId}`, state: { write: true } })
}
</script>

<template>
  <main class="flex flex-col">
    <BackBar title="New project" back="/projects" back-name="Back to projects" />
    <div class="flex-1 overflow-y-auto">
      <form ref="form" data-new-project @submit.prevent="create">
        <section class="px-4 pt-4 pb-4" data-name="Goal">
          <h2 class="font-semibold text-lg tracking-tight">What should be done at the end?</h2>
          <Textarea v-model="goal" class="mt-3 min-h-28 text-sm max-md:text-base" placeholder="Say it like you would to a colleague" aria-label="Goal" maxlength="4000" />
          <div class="mt-2.5 flex flex-wrap gap-1.5"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" @click="goal = i" /></div>
        </section>
        <section class="border-t" data-name="Agents">
          <h3 class="flex min-h-10 items-center px-4 font-medium text-[13px]">Who works on it<span class="data ml-2 font-normal text-muted-foreground">{{ team.length || '' }}</span></h3>
          <ul class="divide-y divide-border/60 border-y">
            <li v-for="a in team" :key="a.id" class="flex min-h-11 items-center gap-3 px-4 text-[13px] max-md:py-1.5"><RoleMark :name="a.name" class="size-6" /><span class="flex flex-1 gap-3 max-md:flex-col max-md:gap-0"><span class="w-40 shrink-0 font-medium">{{ a.name }}</span><span class="flex-1 text-muted-foreground">{{ a.about }}</span></span></li>
          </ul>
        </section>
        <section class="border-b text-[13px]" data-name="Name">
          <div class="flex min-h-11 items-center justify-between gap-4 px-4 max-md:py-1.5"><Label for="pname" class="shrink-0 font-normal text-[13px]">Short name</Label><Input id="pname" v-model="name" class="w-80" maxlength="100" :placeholder="guess || 'Made from the goal'" /></div>
        </section>
        <Failed :problem="problem" :busy="busy" what="The project was not made. Your text is still here." class="px-4 pt-4" @again="create" />
        <div class="flex flex-wrap items-center gap-3 px-4 py-4"><Button type="submit" size="lg" class="max-sm:w-full" :disabled="!!missing || busy">Create project</Button><p class="text-[13px] text-muted-foreground">{{ missing || 'Nothing starts until you say so in the chat.' }}</p></div>
      </form>
    </div>
  </main>
</template>
