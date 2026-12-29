<script setup lang="ts">
import type { ThreadId } from '../state'
import { CheckCircleIcon } from '@lucide/vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Shimmer } from '../elements/shimmer'
import AgentPortrait from '../parts/AgentPortrait.vue'
import HomeStats from '../parts/HomeStats.vue'
import LiveWork from '../parts/LiveWork.vue'
import NeedsDirection from '../parts/NeedsDirection.vue'
import NeedsTime from '../parts/NeedsTime.vue'
import Preview from '../parts/Preview.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import PageBar from '../shell/PageBar.vue'
import { agentNow, agents, company, docs, doing, finished, lastVisit, needsYou, team, threads, working } from '../state'

const router = useRouter()
const openThread = (id: ThreadId, doc?: string) => router.push({ path: `/projects/landing/${id}`, query: doc ? { doc } : {} })
const title = computed(() => ['Nothing needs you right now', 'One question for you'][needsYou.value.length] ?? `${needsYou.value.length} questions for you`)
const limits = computed(() => needsYou.value.filter(t => t.status === 'stopped'))
const asksPick = computed(() => threads.design.status === 'needs')
const done = computed(() => finished.map(id => threads[id]))
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 class="font-semibold">{{ company }}</h1></PageBar>
    <div class="flex-1 overflow-y-auto" tabindex="-1">
      <div class="mx-auto max-w-[76rem] px-4 pt-2 pb-16 md:px-8">
        <HomeStats />

        <section class="mt-8" aria-labelledby="needs">
          <h2 id="needs" class="flex items-center gap-3 font-semibold text-3xl tracking-tight"><CheckCircleIcon v-if="!needsYou.length" class="size-7 text-green-600 dark:text-green-400" />{{ title }}</h2>
          <div v-if="needsYou.length" :class="['mt-6 grid gap-x-10 gap-y-10', asksPick && limits.length && 'xl:grid-cols-[minmax(0,1fr)_20rem]']">
            <NeedsDirection v-if="asksPick" />
            <div v-if="limits.length" :class="['space-y-8', asksPick ? 'max-xl:border-t max-xl:pt-8 xl:border-l xl:pl-10' : 'max-w-md']">
              <NeedsTime v-for="t in limits" :key="t.id" :thread="t" :strong="!asksPick && limits.length === 1" />
            </div>
          </div>
        </section>

        <section class="mt-14" aria-labelledby="working">
          <h2 id="working" class="font-semibold text-xl tracking-tight">Working now</h2>
          <div class="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-10">
            <div v-if="working.length" class="grid gap-5 sm:grid-cols-[repeat(auto-fit,minmax(20rem,1fr))]">
              <button
                v-for="t in working" :key="t.id" type="button" :data-working="t.id" :data-to="`/projects/landing/${t.id}`" :aria-label="`Open ${t.title}`"
                class="group/live flex flex-col overflow-hidden rounded-xl bg-muted p-1.5 text-left outline-none transition-shadow hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring"
                @click="openThread(t.id)"
              >
                <span class="flex w-full items-center gap-3 px-2.5 py-2.5">
                  <AgentPortrait :agent="t.agent" class="size-10" />
                  <span class="flex-1"><span class="block font-medium text-sm">{{ agents[t.agent].name }}</span><Shimmer as="span" class="text-sm">{{ doing(t) }}</Shimmer></span>
                </span>
                <LiveWork :thread="t" class="w-full rounded-lg bg-card shadow-sm ring-1 ring-border" />
                <span class="px-2.5 pt-2.5 pb-1.5 text-muted-foreground text-xs tabular-nums">{{ t.used }} min used, {{ t.limit }} min limit</span>
              </button>
            </div>
            <p v-else class="text-muted-foreground">Nobody is working. New work starts in a project chat.</p>
            <ul class="flex flex-col justify-between gap-1" aria-label="The team">
              <li v-for="a in team" :key="a">
                <button type="button" :data-to="agentNow(a).thread ? `/projects/landing/${agentNow(a).thread}` : `/company/${a}`" class="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="agentNow(a).thread ? openThread(agentNow(a).thread!) : router.push(`/company/${a}`)">
                  <AgentPortrait :agent="a" class="size-12" />
                  <span class="flex-1"><span class="block font-medium text-sm">{{ agents[a].name }}</span><StatusLabel v-if="agentNow(a).status !== 'free'" :status="agentNow(a).status" :word="agentNow(a).status === 'working' ? agentNow(a).text : undefined" /><span v-else class="text-muted-foreground text-xs">Free</span></span>
                </button>
              </li>
            </ul>
          </div>
        </section>

        <section class="mt-14" aria-labelledby="finished">
          <h2 id="finished" class="font-semibold text-xl tracking-tight">Finished since {{ lastVisit }}</h2>
          <div class="mt-4 grid gap-x-6 gap-y-7 md:grid-cols-12">
            <figure v-for="(t, i) in done" :key="t.id" :class="i === 0 ? 'md:col-span-7 md:row-span-2' : i < 3 ? 'md:col-span-5' : 'md:col-span-4'" :data-finished="t.id">
              <Preview v-if="t.result" :doc="t.result" :zoom="i === 0 ? 540 : 600" :class="i === 0 ? 'aspect-[16/10] md:aspect-auto md:h-[calc(100%-3.25rem)]' : i < 3 ? 'aspect-[16/9]' : 'aspect-[4/3]'" :data-to="`/projects/landing/${t.id}`" @open="openThread(t.id, t.result)" />
              <button v-else type="button" class="flex aspect-[16/9] w-full items-center justify-center rounded-lg bg-muted text-muted-foreground" @click="openThread(t.id)">Open the thread</button>
              <figcaption class="mt-3 flex items-center gap-2.5">
                <AgentPortrait :agent="t.agent" class="size-7" />
                <span class="flex-1 truncate font-medium text-sm">{{ t.id === 'design' ? 'Your pick: ' : '' }}{{ t.result ? docs[t.result].title : t.title }}</span>
                <span class="text-muted-foreground text-xs tabular-nums">{{ t.time }}</span>
              </figcaption>
            </figure>
          </div>
        </section>
      </div>
    </div>
  </main>
</template>
