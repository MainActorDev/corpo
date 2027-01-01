<script setup lang="ts">
import type { PluginInfo, PluginsAnswer } from '../../../../server/src/api-types.ts'
import type { CatalogueAnswer, CataloguePlugin } from '../missing'
import { CalendarClockIcon, GraduationCapIcon } from '@lucide/vue'
import { accessIcons } from '@web/parts/access'
import Head from '@web/parts/Head.vue'
import Loading from '@web/parts/Loading.vue'
import PluginMark from '@web/parts/PluginMark.vue'
import RoleMark from '@web/parts/RoleMark.vue'
import BackBar from '@web/shell/BackBar.vue'
import { useAnswer } from '@web/state/live'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useNews } from '../state'

/** The approved list: what is installed, and what is ready to install. The same in both designs. */
const router = useRouter()
const answer = useAnswer<PluginsAnswer>('/api/plugins')
const more = useAnswer<CatalogueAnswer>('/api/catalogue')
const { writers } = useNews()
interface Row { id: string, name: string, about: string, version: string, publisher: string, brings: string, plugin: PluginInfo | null, agents: { id: string, name: string }[] }
const ofCode = (p: PluginInfo): Row => ({ id: p.id, name: p.name, about: p.about, version: p.version, publisher: 'Corpo', brings: p.tools.map(t => t.name).join(', '), plugin: p, agents: p.agents.filter(a => a.allowed) })
const ofFolder = (p: CataloguePlugin): Row => ({ id: p.id, name: p.name, about: p.about, version: p.version, publisher: p.publisher, brings: '', plugin: null, agents: p.installed ? writers.value : [] })
const lists = computed(() => !answer.data || !more.data ? [] : [
  { name: 'Installed', list: [...answer.data.plugins.map(ofCode), ...more.data.plugins.filter(p => p.installed).map(ofFolder)] },
  { name: 'Ready to install', list: more.data.plugins.filter(p => !p.installed).map(ofFolder) },
].filter(l => l.list.length))
const names = (r: Row) => r.agents.map(a => a.name).join(', ')
</script>

<template>
  <main class="flex flex-col" data-name="Plugins">
    <BackBar title="Plugins" />
    <Loading v-if="!answer.data || !more.data" class="flex-1" :problem="answer.problem ?? more.problem" @retry="answer.reload" />
    <div v-else class="flex-1 overflow-y-auto" data-plugin-list>
      <section v-for="l in lists" :key="l.name" :data-name="l.name" class="border-b">
        <Head :title="l.name" :count="l.list.length" />
        <table class="rows">
          <thead><tr><th>Plugin</th><th class="w-28 max-md:hidden">By</th><th class="w-24 max-md:hidden">Version</th><th class="w-64 max-lg:hidden">What it adds</th><th class="w-36 max-md:hidden">{{ l.name === 'Installed' ? 'Agents' : '' }}</th></tr></thead>
          <tbody>
            <tr v-for="p in l.list" :key="p.id" class="h-14 cursor-pointer" :data-plugin-row="p.id" @click="router.push(`/plugins/${p.id}`)">
              <td class="w-full max-w-0 py-1!"><span class="flex items-center gap-3"><PluginMark :id="p.id" class="size-7" /><span class="flex-1"><RouterLink :to="`/plugins/${p.id}`" class="open tap flex items-center font-medium" @click.stop><span class="truncate">{{ p.name }}</span></RouterLink><span class="block truncate text-muted-foreground text-xs">{{ p.about }}</span></span></span></td>
              <td class="text-muted-foreground max-md:hidden">{{ p.publisher }}</td>
              <td class="data max-md:hidden">{{ p.version }}</td>
              <td class="max-lg:hidden"><span v-if="p.plugin" class="flex items-center gap-3 text-muted-foreground"><span class="data">{{ p.brings }}</span><span v-for="x in p.plugin.access" :key="x.text" :title="x.text"><component :is="accessIcons[x.kind]" class="size-3.5" aria-hidden="true" /><span class="sr-only">{{ x.text }}</span></span></span><span v-else class="flex items-center gap-4 text-muted-foreground"><span class="flex items-center gap-1.5"><GraduationCapIcon class="size-3.5" />1 skill</span><span class="flex items-center gap-1.5"><CalendarClockIcon class="size-3.5" />1 schedule</span></span></td>
              <td class="max-md:hidden"><template v-if="l.name === 'Installed'"><span v-if="p.agents.length" class="flex items-center gap-1" :title="names(p)"><RoleMark v-for="a in p.agents.slice(0, 4)" :key="a.id" :name="a.name" /><span class="sr-only">{{ names(p) }}</span></span><span v-else class="text-muted-foreground">No agent yet</span></template></td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
  </main>
</template>
