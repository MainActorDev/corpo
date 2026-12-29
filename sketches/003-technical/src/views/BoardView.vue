<script setup lang="ts">
import type { Status, Thread } from '../state'
import { CheckIcon } from '@lucide/vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import Head from '../parts/Head.vue'
import LiveWork from '../parts/LiveWork.vue'
import Preview from '../parts/Preview.vue'
import RoleMark from '../parts/RoleMark.vue'
import RunId from '../parts/run/RunId.vue'
import ExamplesFound from '../parts/ExamplesFound.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import { agents, count, directions, doing, elapsedOf, endedAt, factsOf, paths, question, span, stats, threads, threadsOf } from '../state'
import ProjectBar from './project/ProjectBar.vue'

const props = defineProps<{ project: string }>()
const router = useRouter()
const all = computed(() => threadsOf(props.project))
const has = (...s: Status[]) => all.value.filter(t => s.includes(t.status))
const columns = computed(() => [
  { id: 'needs', name: 'Needs you', none: 'Nothing needs you.', list: has('needs', 'stopped') },
  { id: 'working', name: 'Working', none: 'Nobody is working.', list: has('working') },
  { id: 'waiting', name: 'Waiting', none: 'Nothing waits.', list: has('waiting', 'halted') },
])
const done = computed(() => has('done').sort((a, b) => b.id === 'design' ? 1 : a.id === 'design' ? -1 : 0))
/** What a waiting task waits for, piece by piece. */
const before = (t: Thread) => (t.after ?? []).map(id => threads[id])
const path = (t: Thread) => `/projects/${props.project}/${t.id}`
</script>

<template>
  <main class="flex flex-col" data-name="Board">
    <ProjectBar :project="project" tab="board" />
    <div v-if="all.length" class="flex-1 overflow-y-auto">
      <!-- Open work: three columns that hold about the same. -->
      <div class="grid border-b lg:grid-cols-3 lg:divide-x max-lg:divide-y">
        <section v-for="c in columns" :key="c.id" :data-column="c.id" :data-name="c.name">
          <Head :title="c.name" :count="c.list.length" />
          <p v-if="!c.list.length" class="border-t px-4 py-3 text-[13px] text-muted-foreground">{{ c.none }}</p>
          <ul class="divide-y border-t">
            <li v-for="t in c.list" :key="t.id" class="relative transition-colors hover:bg-foreground/[0.025]">
              <!-- The whole card opens the thread. The run ID on it still copies. -->
              <button type="button" class="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" :aria-label="`Open ${t.title}`" :data-card="t.id" :data-to="path(t)" @click="router.push(path(t))" />
              <div class="pointer-events-none px-4 pt-2.5 pb-3">
                <div class="flex items-center gap-2.5"><RoleMark :agent="t.agent" /><h3 class="flex-1 truncate font-medium text-[13px]">{{ t.title }}</h3><StatusLabel v-if="c.id !== 'working'" :status="t.status" /><span class="data"><span class="font-medium">{{ elapsedOf(t.id) ? span(elapsedOf(t.id)) : '' }}</span></span></div>
                <div :class="['mt-2 overflow-hidden', t.id === 'examples' && t.status === 'stopped' ? 'min-h-[142px]' : 'h-[142px]']">
                  <div v-if="t.status === 'needs'" class="grid h-full grid-cols-2 gap-2"><Preview v-for="d in directions" :key="d.doc" flat :doc="d.doc" class="aspect-auto h-full rounded-sm" /></div>
                  <LiveWork v-else-if="t.status === 'working'" :thread="t" class="h-full rounded-md border bg-inset" />
                  <ExamplesFound v-else-if="t.id === 'examples' && t.status === 'stopped'" />
                  <ul v-else-if="t.status === 'waiting'" class="h-full divide-y divide-border/60 rounded-md border bg-inset" data-waits>
                    <li class="flex min-h-8 items-center px-3 text-muted-foreground text-xs">Waits for</li>
                    <li v-for="b in before(t)" :key="b.id" class="flex min-h-9 items-center gap-2.5 px-3 text-[13px]"><CheckIcon v-if="b.status === 'done'" class="mx-0.5 size-3.5 shrink-0 text-ok" /><RoleMark v-else :agent="b.agent" class="size-4.5" /><span class="flex-1 truncate">{{ b.status === 'needs' ? 'Your pick' : b.title }}</span><StatusLabel :status="b.status" /></li>
                  </ul>
                  <LiveWork v-else :thread="t" class="h-full rounded-md border bg-inset" />
                </div>
                <p class="mt-2 truncate text-[13px]">{{ c.id === 'needs' ? question(t) : t.status === 'working' ? doing(t) : t.status === 'halted' ? 'You stopped this' : t.waitsFor }}</p>
                <p class="data mt-0.5 flex items-center gap-3 text-muted-foreground"><span class="pointer-events-auto relative"><RunId :thread="t.id" /></span><span v-if="elapsedOf(t.id)">{{ count(factsOf(t.id).input + factsOf(t.id).output) }} tokens</span><span v-if="elapsedOf(t.id)">{{ factsOf(t.id).calls }} calls</span><span class="ml-auto">limit {{ span(t.limit * 60) }}</span></p>
              </div>
            </li>
          </ul>
        </section>
      </div>

      <section data-column="done" data-name="Done">
        <Head title="Done" :count="`${done.length} of ${stats.total}`" />
        <table class="rows">
          <thead><tr><th>Task</th><th class="max-md:hidden">Agent</th><th class="max-sm:hidden">Run</th><th class="max-lg:hidden">Result</th><th class="num">Time</th><th class="num max-xl:hidden">Tokens in</th><th class="num max-xl:hidden">Out</th><th class="num max-lg:hidden">Calls</th><th class="num max-md:hidden">Finished</th></tr></thead>
          <tbody>
            <tr v-for="t in done" :key="t.id" :data-card="t.id" class="max-md:h-11">
              <td class="max-md:max-w-60"><span class="flex items-center gap-2.5"><RoleMark :agent="t.agent" class="md:hidden" /><RouterLink :to="path(t)" class="open tap flex items-center truncate">{{ t.title }}</RouterLink></span></td>
              <td class="max-md:hidden"><span class="flex items-center gap-2"><RoleMark :agent="t.agent" class="size-4.5" />{{ agents[t.agent]!.name }}</span></td>
              <td class="max-sm:hidden"><RunId :thread="t.id" /></td>
              <td class="data max-lg:hidden"><RouterLink v-if="t.result" :to="`/projects/${project}/files?doc=${t.result}`" class="open">{{ paths[t.result] }}</RouterLink></td>
              <td class="num data">{{ span(elapsedOf(t.id)) }}</td>
              <td class="num data text-muted-foreground max-xl:hidden">{{ count(factsOf(t.id).input) }}</td><td class="num data text-muted-foreground max-xl:hidden">{{ count(factsOf(t.id).output) }}</td><td class="num data text-muted-foreground max-lg:hidden">{{ factsOf(t.id).calls }}</td>
              <td class="num data text-muted-foreground max-md:hidden">{{ endedAt(t.id) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </div>
    <div v-else class="flex flex-1 flex-col items-center justify-center gap-1 px-6 pb-20 text-center" data-name="Empty board"><h2 class="font-semibold text-sm">No tasks yet</h2><p class="text-[13px] text-muted-foreground">Say what you need in <RouterLink :to="`/projects/${project}`" class="open text-foreground">the chat</RouterLink>. Tasks show up here.</p></div>
  </main>
</template>
