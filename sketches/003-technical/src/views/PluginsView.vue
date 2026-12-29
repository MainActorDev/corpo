<script setup lang="ts">
import { HandIcon, SearchIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { accessIcons } from '../parts/access'
import Head from '../parts/Head.vue'
import PluginMark from '../parts/PluginMark.vue'
import RoleMark from '../parts/RoleMark.vue'
import Segments from '../parts/Segments.vue'
import BackBar from '../shell/BackBar.vue'
import { agents, depts, installed, plugins, pluginTools, waitingPlugins } from '../state'

const router = useRouter()
const find = ref('')
const dept = ref('All')
const all = ['All', ...depts, 'Everyone'].map(d => [d, d] as const)
const inDept = (p: typeof plugins[number], d: string) => d === 'All' || p.dept === d
const fits = (p: typeof plugins[number]) => inDept(p, dept.value) && `${p.name} ${p.line} ${p.dept} ${p.publisher} ${pluginTools[p.id]!.map(t => t.tool).join(' ')}`.toLowerCase().includes(find.value.trim().toLowerCase())
const lists = computed(() => [{ name: 'Installed', list: installed.value.filter(fits) }, { name: 'Ready to install', list: plugins.filter(p => !p.installed && fits(p)) }].filter(l => l.list.length))
</script>

<template>
  <main class="flex flex-col" data-name="Plugins">
    <BackBar title="Plugins" />
    <div class="flex min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-2.5 py-1.5" data-name="Search and filter">
      <label class="flex h-7 w-72 items-center gap-2 rounded-md border px-2.5 focus-within:ring-2 focus-within:ring-ring max-md:h-11 max-md:w-full"><SearchIcon class="size-3.5 shrink-0 text-muted-foreground" /><span class="sr-only">Search plugins</span><input v-model="find" type="search" placeholder="Search by name, tool or publisher" class="h-full flex-1 bg-transparent text-[13px] outline-none max-md:h-11 max-md:text-base" data-find></label>
      <Segments v-model="dept" label="Department" :options="all" class="max-md:flex-wrap"><template #default="{ id }"><span class="data text-muted-foreground">{{ plugins.filter(p => inDept(p, id)).length }}</span></template></Segments>
    </div>
    <div class="flex-1 overflow-y-auto">
      <section v-for="p in waitingPlugins" :key="p.id" class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3" data-name="Asks for access" data-asks>
        <PluginMark :id="p.id" class="size-9" />
        <div class="min-w-56 flex-1"><h2 class="flex items-center gap-2 font-semibold text-sm"><HandIcon class="size-3.5 text-ask" />{{ p.name }} asks for new access</h2><p class="mt-0.5 text-[13px] text-muted-foreground">{{ p.wants!.why }} Version <span class="data">{{ p.version }}</span> works as before until you answer.</p></div>
        <Button v-to="`/plugins/${p.id}`" class="max-sm:w-full">Review</Button>
      </section>

      <section v-for="l in lists" :key="l.name" :data-name="l.name" class="border-b">
        <Head :title="l.name" :count="l.list.length" />
        <table class="rows table-fixed">
          <thead><tr><th>Plugin</th><th class="w-34 max-md:hidden">Publisher</th><th class="w-20">Version</th><th class="w-[24%] max-lg:hidden">Tools it adds</th><th class="w-28 max-lg:hidden">Asks for</th><th v-if="l.name === 'Installed'" class="w-38 max-sm:hidden">Agents</th><th v-else class="num w-38 max-sm:hidden">Size</th></tr></thead>
          <tbody>
            <tr v-for="p in l.list" :key="p.id" class="h-12 cursor-pointer" :data-plugin-row="p.id" @click="router.push(`/plugins/${p.id}`)">
              <td><span class="flex items-center gap-3"><PluginMark :id="p.id" class="size-7" /><span><RouterLink :to="`/plugins/${p.id}`" class="open font-medium" @click.stop>{{ p.name }}</RouterLink><span class="block truncate text-muted-foreground text-xs">{{ p.line }}</span></span></span></td>
              <td class="text-muted-foreground max-md:hidden">{{ p.publisher }}</td>
              <td class="data">{{ p.version }}</td>
              <td class="data truncate text-muted-foreground max-lg:hidden">{{ pluginTools[p.id]!.map(t => t.tool).join(', ') }}</td>
              <td class="max-lg:hidden"><span class="flex gap-2 text-muted-foreground"><span v-for="x in p.access" :key="x.text" :title="x.text"><component :is="accessIcons[x.kind]" class="size-3.5" /><span class="sr-only">{{ x.text }}</span></span><HandIcon v-if="p.wants" class="size-3.5 text-ask" aria-label="Asks for more" /></span></td>
              <td v-if="l.name === 'Installed'" class="max-sm:hidden"><span v-if="p.allowed.length" class="flex gap-1" role="img" :aria-label="`${p.allowed.map(a => agents[a]!.name).join(', ')} may use it`"><RoleMark v-for="a in p.allowed.slice(0, 6)" :key="a" :agent="a" class="size-4.5" /></span><span v-else class="text-muted-foreground text-xs">No agent yet</span></td>
              <td v-else class="num data text-muted-foreground max-sm:hidden">{{ p.size }}</td>
            </tr>
          </tbody>
        </table>
      </section>
      <p v-if="!lists.length" class="py-20 text-center text-[13px] text-muted-foreground">No plugin fits that. Try another word.</p>
    </div>
  </main>
</template>
