<script setup lang="ts">
import type { PluginInfo, RemovePluginAnswer } from '../../../../server/src/api-types.ts'
import { EllipsisIcon, FileArchiveIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Ask from '../../parts/Ask.vue'
import Tick from '../../parts/Tick.vue'
import { announce } from '../../state/announce'
import { changed } from '../../state/live'
import { useSending } from '../../state/sending'
import { listed } from '../../state/skills'

/** The menu of an installed plugin. Takes it out again, or leads to a newer version of one that came from a file. The question says what stays, and its skills go only when the owner says so. */
const props = defineProps<{ plugin: PluginInfo, canUpdate?: boolean }>()
const router = useRouter()
const asking = ref(false)
const withSkills = ref(false)
watch(asking, () => { withSkills.value = false })
const skills = computed(() => props.plugin.skills.filter(s => s.canRemove).map(s => s.name))
const says = computed(() => `${props.plugin.page ? 'Its page closes, and what you allowed it ends. ' : ''}${props.plugin.ownTools.length ? 'Agents lose its tools. ' : ''}Your briefs and your schedules stay.${skills.value.length ? '' : props.plugin.skills.length ? ' Its skills stay too.' : ''}`)
const { busy, problem, send } = useSending(() => `remove-plugin:${props.plugin.id}`)
async function remove() {
  const { name, id } = props.plugin
  const done = await send<RemovePluginAnswer>(`/api/plugins/${id}/remove`, { withSkills: withSkills.value })
  if (!done)
    return
  asking.value = false
  await router.push('/plugins')
  changed(['/api/plugins', '/api/catalogue', '/api/skills', '/api/agents'], done.asOf)
  announce(`${name} is removed${done.skills.length ? `, with ${listed(done.skills)}` : ''}`)
}
/** The entry of the menu that opened the question is gone, so the focus goes to the button of the menu. */
function closed(e: Event) {
  e.preventDefault()
  document.querySelector<HTMLElement>('[data-more]')?.focus()
}
</script>

<template>
  <DropdownMenu>
    <DropdownMenuTrigger as-child><Button size="icon-sm" variant="outline" aria-label="More for this plugin" data-more><EllipsisIcon /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" class="w-52"><DropdownMenuItem v-if="canUpdate" data-newer @select="router.push(`/plugins/add?for=${plugin.id}`)"><FileArchiveIcon />Add a newer version</DropdownMenuItem><DropdownMenuItem data-remove @select="asking = true"><Trash2Icon />Remove</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>
  <Ask v-model:open="asking" :title="`Remove ${plugin.name}?`" :says="says" yes="Remove" harm :busy="busy" :problem="problem" failed="Not removed." @yes="remove" @closed="closed">
    <button v-if="skills.length" type="button" role="checkbox" :aria-checked="withSkills" class="flex min-h-8 items-center gap-2.5 rounded-sm text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11" data-with-skills @click="withSkills = !withSkills"><Tick :on="withSkills" /><span class="flex-1 [overflow-wrap:anywhere]">Remove the {{ skills.length === 1 ? 'skill' : 'skills' }} {{ listed(skills) }} too. Agents that use {{ skills.length === 1 ? 'it' : 'them' }} lose {{ skills.length === 1 ? 'it' : 'them' }}.</span></button>
  </Ask>
</template>
