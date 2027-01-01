<script setup lang="ts">
import type { PluginsAnswer } from '../../../server/src/api-types.ts'
import { useTitle } from '@vueuse/core'
import { useRouter } from 'vue-router'
import { accessIcons } from '../parts/access'
import Head from '../parts/Head.vue'
import Loading from '../parts/Loading.vue'
import PluginMark from '../parts/PluginMark.vue'
import RoleMark from '../parts/RoleMark.vue'
import BackBar from '../shell/BackBar.vue'
import { useAnswer } from '../state/live'

/** Every plugin in one table. */
useTitle('Plugins - Corpo')
const router = useRouter()
const answer = useAnswer<PluginsAnswer>('/api/plugins')
/** So many marks fit into the column. The names of all are in the title and for a screen reader. */
const MARKS = 4
const users = (p: PluginsAnswer['plugins'][number]) => p.agents.filter(a => a.allowed)
const names = (p: PluginsAnswer['plugins'][number]) => users(p).map(a => a.name).join(', ')
</script>

<template>
  <main class="flex flex-col">
    <BackBar title="Plugins" />
    <Loading v-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else class="flex-1 overflow-y-auto" data-plugin-list>
      <Head title="Installed" :count="answer.data.plugins.length" />
      <table class="rows">
        <thead><tr><th>Plugin</th><th class="max-md:hidden">Version</th><th class="max-lg:hidden">Tools it adds</th><th class="max-lg:hidden">Asks for</th><th class="max-md:hidden">Agents</th></tr></thead>
        <tbody>
          <tr v-for="p in answer.data.plugins" :key="p.id" class="h-14 cursor-pointer" :data-plugin-row="p.id" @click="router.push(`/plugins/${p.id}`)">
            <td class="w-full max-w-0 py-1!">
              <span class="flex items-center gap-3"><PluginMark :id="p.id" class="size-7" /><span class="min-w-0 flex-1">
                <RouterLink :to="`/plugins/${p.id}`" class="open tap flex items-center font-medium" @click.stop><span class="truncate">{{ p.name }}</span></RouterLink>
                <span class="block truncate text-muted-foreground text-xs">{{ p.about }}</span>
                <span class="block truncate text-muted-foreground text-xs md:hidden">{{ names(p) || 'No agent yet' }}</span>
              </span></span>
            </td>
            <td class="data max-md:hidden">{{ p.version }}</td>
            <td class="data text-muted-foreground max-lg:hidden">{{ p.tools.map(t => t.name).join(', ') }}</td>
            <td class="max-lg:hidden"><span class="flex gap-2 text-muted-foreground"><span v-for="x in p.access" :key="x.text" :title="x.text"><component :is="accessIcons[x.kind]" class="size-3.5" aria-hidden="true" /><span class="sr-only">{{ x.text }}</span></span></span></td>
            <td class="max-md:hidden" data-used-by><span v-if="users(p).length" class="flex items-center gap-1" :title="names(p)"><RoleMark v-for="a in users(p).slice(0, MARKS)" :key="a.id" :name="a.name" /><span v-if="users(p).length > MARKS" class="data text-muted-foreground" aria-hidden="true">+{{ users(p).length - MARKS }}</span><span class="sr-only">{{ names(p) }}</span></span><span v-else class="text-muted-foreground">No agent yet</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </main>
</template>
