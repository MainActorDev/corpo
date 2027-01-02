<script setup lang="ts">
import type { CatalogueAnswer, CataloguePlugin, PluginInfo, PluginsAnswer, SkillsAnswer } from '../../../server/src/api-types.ts'
import { CalendarClockIcon, GraduationCapIcon, PanelTopIcon, PlusIcon, WrenchIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { accessIcons } from '../parts/access'
import Head from '../parts/Head.vue'
import Loading from '../parts/Loading.vue'
import PluginMark from '../parts/PluginMark.vue'
import RoleMark from '../parts/RoleMark.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import BackBar from '../shell/BackBar.vue'
import { useAnswer } from '../state/live'
import { pluginAt } from '../state/plugin-at'

/** What is installed, and what can be installed. */
useTitle('Plugins - Corpo')
const router = useRouter()
const answer = useAnswer<PluginsAnswer>('/api/plugins')
const more = useAnswer<CatalogueAnswer>('/api/catalogue')
const skills = useAnswer<SkillsAnswer>('/api/skills')
/** So many marks fit into the column. The names of all are in the title and for a screen reader. */
const MARKS = 4

interface Row { id: string, name: string, about: string, fromFile: boolean, version: string, by: string, tools: string, access: PluginInfo['access'], adds: { icon: object, text: string }[], agents: string[], status: { status: 'ok' | 'off' | 'waiting', word: string } | null, problem: string }
const addsOf = (p: PluginInfo | CataloguePlugin): Row['adds'] => [
  ...p.page ? [{ icon: PanelTopIcon, text: '1 page' }] : [], ...p.ownTools.length ? [{ icon: WrenchIcon, text: `${p.ownTools.length} ${p.ownTools.length === 1 ? 'tool' : 'tools'}` }] : [], ...p.skills.length ? [{ icon: GraduationCapIcon, text: `${p.skills.length} ${p.skills.length === 1 ? 'skill' : 'skills'}` }] : [], ...p.schedule ? [{ icon: CalendarClockIcon, text: '1 schedule' }] : [],
]
/** Nobody checked what a folder says about who made it. */
const says = (p: PluginInfo | CataloguePlugin) => p.publisher ? `Says: ${p.publisher}` : 'Does not say'
function installedRow(p: PluginInfo): Row {
  const folder = more.data?.plugins.find(x => x.id === p.id)
  const allowed = p.agents.filter(a => a.allowed).map(a => a.name)
  const users = p.kind === 'corpo' ? allowed : [...new Set([...allowed, ...skills.data?.skills.filter(s => p.skills.some(x => x.id === s.id)).flatMap(s => s.agents.map(a => a.name)) ?? []])]
  return {
    id: p.id, name: p.name, about: p.about, fromFile: p.origin === 'file', version: p.version, by: p.kind === 'corpo' ? 'Corpo' : says(p), tools: p.tools.map(t => t.name).join(', '), access: p.access, adds: p.kind === 'corpo' ? [] : addsOf(p), agents: users,
    status: folder?.state === 'update' ? { status: 'waiting', word: 'Update ready' } : folder?.state === 'damaged' ? { status: 'off', word: folder.waitingSince ? 'New file is damaged' : 'Folder is damaged' } : null, problem: folder?.state === 'damaged' ? folder.problem ?? '' : '',
  }
}
const readyRow = (p: CataloguePlugin): Row => ({ id: p.id, name: p.name, about: p.about, fromFile: p.origin === 'file', version: p.version, by: p.state === 'damaged' ? '' : says(p), tools: '', access: [], adds: addsOf(p), agents: [], status: p.state === 'damaged' ? { status: 'off', word: 'Damaged' } : p.origin === 'file' ? { status: 'waiting', word: 'Waits for you' } : null, problem: p.problem ?? '' })
const lists = computed(() => !answer.data || !more.data ? [] : [
  { name: 'Installed', list: answer.data.plugins.map(installedRow) },
  { name: 'Ready to install', list: more.data.plugins.filter(p => !p.installed).map(readyRow) },
].filter(l => l.list.length))
/** What happened on the page before, such as a package that was thrown away. */
const note = String((history.state as { note?: string } | null)?.note ?? '')
const said = ref<HTMLElement | null>(null)
onMounted(() => said.value?.focus({ preventScroll: true }))
function reload() {
  answer.reload()
  more.reload()
}
</script>

<template>
  <main class="flex flex-col" data-name="Plugins">
    <BackBar title="Plugins"><Button size="sm" as-child><RouterLink to="/plugins/add" data-add-plugin><PlusIcon class="size-3.5" />Add a plugin</RouterLink></Button></BackBar>
    <p v-if="note" ref="said" tabindex="-1" role="status" class="border-b bg-inset px-4 py-2 text-[13px] outline-none [overflow-wrap:anywhere]" data-note>{{ note }}</p>
    <Loading v-if="!answer.data || !more.data" class="flex-1" :problem="answer.problem ?? more.problem" @retry="reload" />
    <div v-else class="flex-1 overflow-y-auto" data-plugin-list>
      <section v-for="l in lists" :key="l.name" :data-name="l.name" class="border-b">
        <Head :title="l.name" :count="l.list.length" />
        <table class="rows">
          <thead><tr><th>Plugin</th><th class="w-32 max-md:hidden">By</th><th class="w-24 max-md:hidden">Version</th><th class="w-72 max-lg:hidden">What it adds</th><th class="w-36 max-md:hidden">{{ l.name === 'Installed' ? 'Agents' : '' }}</th></tr></thead>
          <tbody>
            <tr v-for="p in l.list" :key="p.id" class="h-14 cursor-pointer" :data-plugin-row="p.id" @click="router.push(pluginAt(p.id))">
              <td class="w-full max-w-0 py-1!">
                <span class="flex items-center gap-3"><PluginMark :id="p.id" class="size-7" /><span class="flex-1">
                  <span class="flex items-center gap-3"><RouterLink :to="pluginAt(p.id)" class="open tap flex items-center font-medium max-md:min-w-11" @click.stop><span class="truncate">{{ p.name }}</span></RouterLink><StatusLabel v-if="p.status" v-bind="p.status" /></span>
                  <span v-if="p.about || p.fromFile" class="block truncate text-muted-foreground text-xs"><span v-if="p.fromFile" class="text-foreground" data-from-file>From a file{{ p.about ? '. ' : '' }}</span>{{ p.about }}</span>
                  <span v-if="p.problem" class="block whitespace-normal text-muted-foreground text-xs [overflow-wrap:anywhere]" data-problem>{{ p.problem }}</span>
                  <span v-if="l.name === 'Installed'" class="block truncate text-muted-foreground text-xs md:hidden">{{ p.agents.join(', ') || 'No agent yet' }}</span>
                </span></span>
              </td>
              <td class="text-muted-foreground max-md:hidden"><span class="block max-w-32 truncate" :title="p.by">{{ p.by }}</span></td>
              <td class="data max-md:hidden"><span class="block max-w-24 truncate" :title="p.version">{{ p.version }}</span></td>
              <td class="max-lg:hidden"><span class="flex items-center gap-3 text-muted-foreground"><span v-if="p.tools" class="data">{{ p.tools }}</span><span v-for="x in p.access" :key="x.text" :title="x.text"><component :is="accessIcons[x.kind]" class="size-3.5" aria-hidden="true" /><span class="sr-only">{{ x.text }}</span></span><span v-for="x in p.adds" :key="x.text" class="flex items-center gap-1.5"><component :is="x.icon" class="size-3.5" aria-hidden="true" />{{ x.text }}</span></span></td>
              <td class="max-md:hidden" data-used-by><template v-if="l.name === 'Installed'"><span v-if="p.agents.length" class="flex items-center gap-1" :title="p.agents.join(', ')"><RoleMark v-for="a in p.agents.slice(0, MARKS)" :key="a" :name="a" /><span v-if="p.agents.length > MARKS" class="data text-muted-foreground" aria-hidden="true">+{{ p.agents.length - MARKS }}</span><span class="sr-only">{{ p.agents.join(', ') }}</span></span><span v-else class="text-muted-foreground">No agent yet</span></template></td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </main>
</template>
