<script setup lang="ts">
import { ArrowRightIcon, CheckCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import Head from '../parts/Head.vue'
import HomeStats from '../parts/HomeStats.vue'
import NeedsDirection from '../parts/NeedsDirection.vue'
import NeedsTime from '../parts/NeedsTime.vue'
import Preview from '../parts/Preview.vue'
import RoleMark from '../parts/RoleMark.vue'
import RunId from '../parts/run/RunId.vue'
import StepNow from '../parts/run/StepNow.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import PageBar from '../shell/PageBar.vue'
import { agentNow, agents, company, count, doing, elapsedOf, endedAt, factsOf, finished, lastVisit, needsYou, paths, sizeOf, span, team, threads, working } from '../state'

const router = useRouter()
const title = computed(() => ['Nothing needs you right now', 'One question for you'][needsYou.value.length] ?? `${needsYou.value.length} questions for you`)
const limits = computed(() => needsYou.value.filter(t => t.status === 'stopped'))
const asksPick = computed(() => threads.design.status === 'needs')
const done = computed(() => finished.map(id => threads[id]))
const next = (a: string) => agentNow(a).thread ? `/projects/landing/${agentNow(a).thread}` : `/company/${a}`
</script>

<template>
  <main class="flex flex-col" data-name="Home">
    <PageBar><h1 class="font-semibold text-sm">{{ company }}</h1></PageBar>
    <div class="flex-1 overflow-y-auto" tabindex="-1">
      <HomeStats />

      <section class="border-b" aria-labelledby="needs" data-name="Needs you">
        <h2 id="needs" class="flex min-h-11 items-center gap-2 px-4 pt-1 font-semibold text-base"><CheckCircleIcon v-if="!needsYou.length" class="size-4 text-ok" />{{ title }}</h2>
        <div v-if="needsYou.length" :class="['border-t', asksPick && limits.length && 'grid xl:grid-cols-[minmax(0,1fr)_25rem]']">
          <NeedsDirection v-if="asksPick" />
          <div v-if="limits.length" :class="['divide-y', asksPick ? 'max-xl:border-t xl:border-l' : 'max-w-xl']"><NeedsTime v-for="t in limits" :key="t.id" :thread="t" :strong="!asksPick && limits.length === 1" /></div>
        </div>
      </section>

      <section class="border-b" data-name="Live runs">
        <Head title="Live runs" :count="working.length" />
        <table v-if="working.length" class="rows">
          <thead><tr><th>Agent</th><th class="max-md:hidden">Task</th><th class="max-md:hidden">Run</th><th class="max-lg:hidden">Current step</th><th class="num">Time</th><th class="num max-md:hidden">Limit</th><th class="num max-xl:hidden">Tokens</th><th class="w-10"><span class="sr-only">Open</span></th></tr></thead>
          <tbody>
            <tr v-for="t in working" :key="t.id" class="h-13 cursor-pointer" :data-working="t.id" @click="router.push(`/projects/landing/${t.id}`)">
              <td><span class="flex items-center gap-2.5"><RoleMark :agent="t.agent" /><span><span class="block">{{ agents[t.agent].name }}</span><span class="block max-w-52 truncate text-muted-foreground text-xs md:hidden">{{ t.title }}</span></span></span></td>
              <td class="max-md:hidden"><RouterLink :to="`/projects/landing/${t.id}`" class="open font-medium" @click.stop>{{ t.title }}</RouterLink><StatusLabel status="working" :word="doing(t)" class="flex" /></td>
              <td class="max-md:hidden"><RunId :thread="t.id" /></td>
              <td class="w-full max-w-0 max-lg:hidden"><StepNow :thread="t.id" /></td>
              <td class="num data font-medium">{{ span(elapsedOf(t.id)) }}</td>
              <td class="num data text-muted-foreground max-md:hidden">{{ span(t.limit * 60) }}</td>
              <td class="num data text-muted-foreground max-xl:hidden">{{ count(factsOf(t.id).input) }} in, {{ count(factsOf(t.id).output) }} out</td>
              <td><ArrowRightIcon class="size-3.5 text-muted-foreground" /></td>
            </tr>
          </tbody>
        </table>
        <p v-else class="border-t px-4 py-3 text-[13px] text-muted-foreground">Nobody is working. New work starts in a project chat.</p>
      </section>

      <div class="grid xl:grid-cols-[minmax(0,1fr)_25rem]">
        <section data-name="Finished">
          <Head :title="`Finished since ${lastVisit}`" :count="done.length" />
          <table class="rows">
            <thead><tr><th>Result</th><th class="max-md:hidden">File</th><th class="max-sm:hidden">Run</th><th class="num max-lg:hidden">Lines</th><th class="num">Finished</th></tr></thead>
            <tbody>
              <tr v-for="t in done" :key="t.id" class="h-14" :data-finished="t.id">
                <td class="max-md:whitespace-normal"><span class="flex items-center gap-3"><Preview v-if="t.result" :doc="t.result" class="aspect-[16/10] w-16 shrink-0 max-md:w-18 rounded-sm" :data-to="`/projects/landing/${t.id}?doc=${t.result}`" @open="router.push(`/projects/landing/${t.id}?doc=${t.result}`)" /><span><RouterLink :to="`/projects/landing/${t.id}`" class="open font-medium">{{ t.title }}</RouterLink><span class="flex items-center gap-1.5 text-muted-foreground text-xs"><RoleMark :agent="t.agent" class="size-3.5" />{{ agents[t.agent].name }}</span></span></span></td>
                <td class="data max-md:hidden">{{ t.result ? paths[t.result] : '' }}</td>
                <td class="max-sm:hidden"><RunId :thread="t.id" /></td>
                <td class="num data text-muted-foreground max-lg:hidden">{{ t.result ? sizeOf(t.result).lines : '' }}</td>
                <td class="num data text-muted-foreground">{{ endedAt(t.id) }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section class="max-xl:border-t xl:border-l" data-name="Team">
          <Head title="Team" :count="team.length"><Button size="sm" variant="ghost" v-to="'/company'">Company</Button></Head>
          <ul class="divide-y divide-border/60 border-t" aria-label="The team">
            <li v-for="a in team" :key="a"><button type="button" :data-to="next(a)" class="tap flex min-h-9 w-full items-center gap-2.5 px-4 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" @click="router.push(next(a))"><RoleMark :agent="a" /><span class="flex-1 truncate">{{ agents[a].name }}</span><StatusLabel :status="agentNow(a).status" /></button></li>
          </ul>
        </section>
      </div>
    </div>
  </main>
</template>
