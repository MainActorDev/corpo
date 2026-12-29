<script setup lang="ts">
import { SearchIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import AgentPortrait from '../parts/AgentPortrait.vue'
import PluginMark from '../parts/PluginMark.vue'
import BackBar from '../shell/BackBar.vue'
import { depts, installed, plugins, waitingPlugins } from '../state'

const find = ref('')
const dept = ref('All')
const all = ['All', ...depts, 'Everyone']
const fits = (p: typeof plugins[number]) => (dept.value === 'All' || p.dept === dept.value) && `${p.name} ${p.line} ${p.dept}`.toLowerCase().includes(find.value.trim().toLowerCase())
const mine = computed(() => installed.value.filter(fits))
const free = computed(() => [...depts, 'Everyone'].map(d => ({ name: d, list: plugins.filter(p => !p.installed && p.dept === d && fits(p)) })).filter(g => g.list.length))
</script>

<template>
  <main class="flex flex-col" data-name="Plugins">
    <BackBar title="Plugins" />
    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[76rem] px-4 pt-7 pb-16 md:px-8">
        <div class="flex flex-wrap items-center gap-x-8 gap-y-5" data-name="Search and filter">
          <h2 class="flex-1 whitespace-nowrap font-semibold text-3xl tracking-tight">What agents can use</h2>
          <label class="flex h-11 w-80 items-center gap-2.5 rounded-xl bg-muted px-3.5 focus-within:ring-[3px] focus-within:ring-ring/50 max-sm:w-full"><SearchIcon class="size-4 shrink-0 text-muted-foreground" /><span class="sr-only">Search plugins</span><input v-model="find" type="search" placeholder="Search plugins" class="h-11 flex-1 bg-transparent text-sm outline-none max-md:text-base" data-find></label>
        </div>
        <div class="mt-5 flex flex-wrap gap-1.5" role="group" aria-label="Department" data-name="Departments">
          <button v-for="d in all" :key="d" type="button" :aria-pressed="dept === d" :class="['tap h-8 rounded-full px-3.5 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', dept === d ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground']" @click="dept = d">{{ d }}</button>
        </div>

        <section v-for="p in waitingPlugins" :key="p.id" class="mt-7 flex items-center gap-6 rounded-2xl bg-muted p-6 max-sm:flex-col max-sm:items-start max-sm:gap-4 max-sm:p-5" data-name="Asks for access" data-asks>
          <PluginMark :id="p.id" class="size-20 max-sm:size-14" />
          <div class="flex-1"><h3 class="text-balance font-semibold text-xl tracking-tight">{{ p.name }} asks for new access</h3><p class="mt-1 text-muted-foreground">{{ p.wants!.why }} It works as before until you answer.</p></div>
          <Button v-to="`/plugins/${p.id}`" class="max-sm:w-full">Review</Button>
        </section>

        <section v-if="mine.length" class="mt-10" data-name="Installed">
          <h3 class="font-semibold text-xl tracking-tight">Installed</h3>
          <ul class="mt-3 grid gap-x-10 lg:grid-cols-2">
            <li v-for="p in mine" :key="p.id" class="border-b">
              <RouterLink :to="`/plugins/${p.id}`" :data-plugin-row="p.id" class="-mx-2 flex items-center gap-4 rounded-lg px-2 py-3.5 outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
                <PluginMark :id="p.id" class="size-12" />
                <span class="flex-1"><span class="block truncate font-medium">{{ p.name }}</span><span class="block truncate text-muted-foreground text-sm">{{ p.line }}</span></span>
                <span v-if="p.allowed.length" class="-space-x-2 flex shrink-0" role="img" :aria-label="`${p.allowed.length} agents may use it`"><AgentPortrait v-for="a in p.allowed.slice(0, 5)" :key="a" :agent="a" class="size-7 ring-2 ring-background" /></span>
                <span v-else class="shrink-0 text-muted-foreground text-xs">No agent yet</span>
              </RouterLink>
            </li>
          </ul>
        </section>

        <section v-if="free.length" class="mt-12" data-name="Available">
          <h3 class="font-semibold text-xl tracking-tight">Ready to install</h3>
          <div class="mt-5 columns-3 gap-x-10 max-lg:columns-2 max-sm:columns-1">
            <div v-for="g in free" :key="g.name" class="break-inside-avoid pb-8">
              <h4 class="font-medium text-muted-foreground text-sm">{{ g.name === 'Everyone' ? 'For everyone' : g.name }}</h4>
              <ul class="mt-2">
                <li v-for="p in g.list" :key="p.id">
                  <RouterLink :to="`/plugins/${p.id}`" :data-plugin-row="p.id" class="-mx-2 flex items-center gap-3.5 rounded-lg px-2 py-2.5 outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"><PluginMark :id="p.id" class="size-11" /><span class="flex-1"><span class="block font-medium text-sm">{{ p.name }}</span><span class="block text-muted-foreground text-sm">{{ p.line }}</span></span></RouterLink>
                </li>
              </ul>
            </div>
          </div>
        </section>
        <p v-if="!mine.length && !free.length" class="py-24 text-center text-muted-foreground">No plugin fits that. Try another word.</p>
      </div>
    </div>
  </main>
</template>
