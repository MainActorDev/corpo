<script setup lang="ts">
import type { Skill } from '../skills'
import { DownloadIcon, EllipsisIcon, PencilIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import Ask from '@web/parts/Ask.vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { skillAt, skillsAt } from '../place'
import { nameOf } from '../server'
import { download, remove, usedBy } from '../skills'

/** Edit, download and remove. The question before a removal names the agents that use the skill. */
const props = defineProps<{ skill: Skill }>()
const route = useRoute()
const router = useRouter()
const here = computed(() => skillAt(props.skill.name))
const says = computed(() => {
  const names = usedBy(props.skill).map(id => `the ${nameOf(id)}`)
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} use it` : names[0] ? `${names[0]} uses it` : 'no agent uses it'
  return `${who[0]!.toUpperCase()}${who.slice(1)}. ${names.length ? 'Tasks that start after this work without it. Tasks that have started keep it. ' : ''}This cannot be undone.`
})
async function yes() {
  const { skill } = props
  await router.replace(skillsAt())
  remove(skill)
}
function closed(e: Event) {
  e.preventDefault()
  document.querySelector<HTMLElement>('[data-more]')?.focus()
}
</script>

<template>
  <div class="flex items-center gap-1.5">
    <Button size="sm" as-child><RouterLink :to="`${here}?edit=1`" data-edit><PencilIcon class="size-3.5" />Edit</RouterLink></Button>
    <DropdownMenu>
      <DropdownMenuTrigger as-child><Button size="icon-sm" variant="outline" aria-label="More for this skill" data-more><EllipsisIcon /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-48">
        <DropdownMenuItem class="max-md:min-h-11" @select="download(skill)"><DownloadIcon />Download</DropdownMenuItem>
        <DropdownMenuItem class="max-md:min-h-11" @select="router.push(`${here}?remove=1`)"><Trash2Icon />Remove</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Ask :open="route.query.remove === '1'" :title="`Remove ${skill.name}?`" :says="says" yes="Remove" harm @update:open="router.replace(here)" @yes="yes" @closed="closed" />
  </div>
</template>
