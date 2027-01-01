<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import { CheckIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import RoleMark from '../../parts/RoleMark.vue'
import { computed } from 'vue'
import Card from './Card.vue'

/** A new Corpo has no numbers to show. So it shows what to do first, and who is ready to work. */
const props = defineProps<{ d: HomeAnswer }>()
const steps = computed(() => [
  { title: 'Add an AI provider', text: 'Agents think with a model that you choose: from a service with your own key, or on this machine.', done: props.d.hasModel, to: '/settings/models', button: 'Open AI models' },
  { title: 'Make your first project', text: 'Say what should be there at the end. All work and all files stand in a project.', done: props.d.hasProject, to: '/projects/new', button: 'New project' },
  { title: 'Write in its chat what you want', text: 'The Coordinator reads it and decides who works. From then on this page shows who does what, and what it costs.', done: false, to: '', button: '' },
])
const next = computed(() => steps.value.findIndex(s => !s.done))
</script>

<template>
  <div class="grid gap-3 min-[75rem]:grid-cols-2">
    <Card id="first" title="Three steps to the first result">
      <ol class="divide-y divide-border/65 border-t">
        <li v-for="(s, i) in steps" :key="s.title" class="flex flex-wrap items-center gap-x-3 gap-y-3 px-4 py-4" :data-step="i + 1" :aria-current="next === i ? 'step' : undefined">
          <span :class="['flex size-7 shrink-0 items-center justify-center self-start rounded-full border font-medium text-[13px] tabular-nums', s.done ? 'border-ok text-ok' : next === i ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground']"><CheckIcon v-if="s.done" class="size-4" aria-label="Done" /><template v-else>{{ i + 1 }}</template></span>
          <div class="min-w-52 flex-1"><h3 class="font-semibold text-sm leading-5">{{ s.title }}</h3><p class="mt-0.5 text-[13px] text-muted-foreground leading-5">{{ s.text }}</p></div>
          <Button v-if="s.to && !s.done" :variant="next === i ? 'default' : 'outline'" class="max-md:w-full" as-child><RouterLink :to="s.to">{{ s.button }}</RouterLink></Button>
        </li>
      </ol>
    </Card>
    <Card id="ready" title="Your agents" :note="d.hasModel ? 'Ready for work' : 'They wait for an AI model'">
      <template #link><RouterLink to="/company/hire" class="open tap flex items-center text-muted-foreground text-xs hover:text-foreground">Hire an agent</RouterLink></template>
      <ul class="divide-y divide-border/65 border-t">
        <li v-for="a in d.agents.list" :key="a.id" class="flex min-h-15 items-center gap-3 px-4 py-2.5 text-[13px]"><RoleMark :name="a.name" class="size-7" /><div class="flex-1"><RouterLink :to="`/company/${a.id}`" class="open tap flex items-center font-medium"><span class="truncate">{{ a.name }}</span></RouterLink><p class="text-muted-foreground text-xs leading-5">{{ a.about }}</p></div></li>
      </ul>
    </Card>
  </div>
</template>
