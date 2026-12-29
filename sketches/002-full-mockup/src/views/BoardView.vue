<script setup lang="ts">
import type { Status, Thread } from '../state'
import { ArrowRightIcon, CheckIcon, CornerDownRightIcon } from '@lucide/vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import AgentPortrait from '../parts/AgentPortrait.vue'
import ExamplesFound from '../parts/ExamplesFound.vue'
import LiveWork from '../parts/LiveWork.vue'
import Preview from '../parts/Preview.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import { agents, directions, docs, doing, question, threads, threadsOf } from '../state'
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
const done = computed(() => has('done'))
/** What a waiting task waits for, piece by piece. */
const before = (t: Thread) => (t.after ?? []).map(id => threads[id])
const state = (b: Thread) => ({ done: 'Done', needs: 'Two directions are ready', working: doing(b) } as Record<string, string>)[b.status] ?? 'Not running now'
const open = (t: Thread) => router.push(`/projects/${props.project}/${t.id}`)
const card = 'group/card block w-full rounded-xl text-left outline-none transition-shadow focus-visible:ring-[3px] focus-visible:ring-ring'
</script>

<template>
  <main class="flex flex-col" data-name="Board">
    <ProjectBar :project="project" tab="board" />
    <div v-if="all.length" class="flex-1 overflow-y-auto">
      <div class="grid gap-x-8 gap-y-10 px-4 pt-6 pb-14 sm:grid-cols-2 md:px-7 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.85fr)]">
        <section v-for="c in columns" :key="c.id" :data-column="c.id" :data-name="c.name">
          <h2 class="flex items-baseline gap-2 font-semibold text-xl tracking-tight">{{ c.name }}<span class="font-normal text-base text-muted-foreground tabular-nums">{{ c.list.length }}</span></h2>
          <p v-if="!c.list.length" class="mt-4 text-muted-foreground text-sm">{{ c.none }}</p>
          <ul class="mt-4 space-y-5">
            <li v-for="t in c.list" :key="t.id">
              <button v-if="c.id === 'waiting'" type="button" :class="[card, 'hover:bg-accent']" :data-card="t.id" :data-to="`/projects/${project}/${t.id}`" @click="open(t)">
                <span class="flex items-center gap-3"><AgentPortrait :agent="t.agent" class="size-10" /><span class="flex-1"><span class="block font-medium leading-tight">{{ t.title }}</span><span class="block text-muted-foreground text-xs">{{ agents[t.agent]!.name }}</span></span></span>
                <span v-if="t.status === 'halted'" class="mt-3 block"><StatusLabel :status="t.status" /></span>
                <span v-else class="mt-2 ml-5 block space-y-3 border-l-2 pt-1 pb-1 pl-8" data-waits>
                  <span class="block text-muted-foreground text-xs">Waits for</span>
                  <span v-for="b in before(t)" :key="b.id" class="flex items-center gap-2.5 text-sm"><CheckIcon v-if="b.status === 'done'" class="mx-1 size-5 shrink-0 text-green-600 dark:text-green-400" /><AgentPortrait v-else :agent="b.agent" class="size-7" /><span class="flex-1 leading-tight">{{ b.status === 'needs' ? 'Your pick' : b.title }}<span class="mt-0.5 block text-muted-foreground text-xs">{{ state(b) }}</span></span></span>
                </span>
              </button>

              <button v-else type="button" :class="[card, 'bg-muted p-1.5 hover:shadow-lg']" :data-card="t.id" :data-to="`/projects/${project}/${t.id}`" @click="open(t)">
                <span v-if="t.status === 'needs'" class="grid grid-cols-2 gap-1.5"><Preview v-for="d in directions" :key="d.doc" flat :doc="d.doc" class="aspect-[4/3.6]" /></span>
                <LiveWork v-else-if="t.status === 'working'" :thread="t" class="h-44 rounded-lg bg-card shadow-sm ring-1 ring-border" />
                <span v-else-if="t.id === 'examples'" class="block rounded-lg bg-card p-3 shadow-sm ring-1 ring-border"><ExamplesFound /></span>
                <span class="flex items-center gap-3 px-2 pt-3 pb-2"><AgentPortrait :agent="t.agent" class="size-9 self-start" /><span class="flex-1"><span class="block text-balance font-medium leading-tight">{{ c.id === 'needs' ? question(t) : t.title }}</span><StatusLabel :status="t.status" :word="t.status === 'working' ? doing(t) : undefined" class="mt-1" /><span v-if="t.status === 'working'" class="mt-0.5 block text-muted-foreground text-xs tabular-nums">{{ t.used }} min used, {{ t.limit }} min limit</span></span><ArrowRightIcon v-if="c.id === 'needs'" class="size-4 shrink-0 text-muted-foreground" /></span>
              </button>
            </li>
          </ul>
        </section>

        <section data-column="done" data-name="Done">
          <h2 class="flex items-baseline gap-2 font-semibold text-xl tracking-tight">Done<span class="font-normal text-base text-muted-foreground tabular-nums">{{ done.length }}</span></h2>
          <ul class="mt-3">
            <li v-for="t in done" :key="t.id">
              <button type="button" :data-card="t.id" :data-to="`/projects/${project}/${t.id}`" class="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg p-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="open(t)">
                <Preview v-if="t.result" flat :doc="t.result" class="aspect-[4/3] w-16 shrink-0 rounded-md" /><span v-else class="flex aspect-[4/3] w-16 shrink-0 items-center justify-center rounded-md bg-muted"><CornerDownRightIcon class="size-4 text-muted-foreground" /></span>
                <span class="flex-1"><span class="block font-medium text-sm leading-tight">{{ t.result ? docs[t.result].title : t.title }}</span><span class="mt-0.5 block text-muted-foreground text-xs">{{ agents[t.agent]!.name }}</span></span>
              </button>
            </li>
          </ul>
        </section>
      </div>
    </div>
    <div v-else class="flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-20 text-center" data-name="Empty board"><h2 class="font-semibold text-xl tracking-tight">No tasks yet</h2><p class="text-muted-foreground">Say what you need in <RouterLink :to="`/projects/${project}`" class="font-medium text-foreground underline underline-offset-4">the chat</RouterLink>. Tasks show up here.</p></div>
  </main>
</template>
