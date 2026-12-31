<script setup lang="ts">
import type { RemovedAnswer, SkillDetail } from '../../../../server/src/api-types.ts'
import { DownloadIcon, EllipsisIcon, PencilIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { announce } from '../../state/announce'
import { changed } from '../../state/live'
import { useSending } from '../../state/sending'
import { download, listed } from '../../state/skills'
import Ask from '../Ask.vue'

/** Edit, download and remove. The question before a removal names the agents that use the skill. */
const props = defineProps<{ skill: SkillDetail }>()
const router = useRouter()
const says = computed(() => {
  const names = props.skill.agents.filter(a => a.on).map(a => `the ${a.name}`)
  const who = names.length ? `${listed(names, 5)} ${names.length === 1 ? 'uses' : 'use'} it` : 'no agent uses it'
  return `${who[0]!.toUpperCase()}${who.slice(1)}. ${names.length ? 'Tasks that start after this work without it. Tasks that have started keep it. ' : ''}This cannot be undone.`
})
const asking = ref(false)
const { busy, problem, send } = useSending(() => `remove-skill:${props.skill.id}`)
async function remove() {
  const { id, name } = props.skill
  const done = await send<RemovedAnswer>(`/api/skills/${id}/remove`)
  if (!done)
    return
  await router.replace('/company/skills')
  changed(['/api/skills', '/api/agents'], done.asOf)
  announce(`${name} is removed`)
}
/** The entry of the menu that opened the question is gone, so the focus goes to the button of the menu. */
function closed(e: Event) {
  e.preventDefault()
  document.querySelector<HTMLElement>('[data-more]')?.focus()
}
</script>

<template>
  <div class="flex items-center gap-1.5">
    <Button size="sm" as-child><RouterLink :to="`/company/skills/${skill.id}?edit=1`" data-edit><PencilIcon class="size-3.5" />Edit</RouterLink></Button>
    <DropdownMenu>
      <DropdownMenuTrigger as-child><Button size="icon-sm" variant="outline" aria-label="More for this skill" data-more><EllipsisIcon /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-48">
        <DropdownMenuItem @select="download(skill)"><DownloadIcon />Download</DropdownMenuItem>
        <DropdownMenuItem @select="asking = true"><Trash2Icon />Remove</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Ask v-model:open="asking" :title="`Remove ${skill.name}?`" :says="says" yes="Remove" harm :busy="busy" :problem="problem" failed="Not removed." @yes="remove" @closed="closed" />
  </div>
</template>
