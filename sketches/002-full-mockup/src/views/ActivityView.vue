<script setup lang="ts">
import type { DocId, Event, EventKind } from '../state'
import { BlocksIcon, CheckIcon, FilterXIcon, MessageCircleQuestionIcon, PlayIcon, RotateCwIcon, ServerIcon, TimerOffIcon, TriangleAlertIcon, UserPlusIcon, UserRoundIcon, WrenchIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import AgentPortrait from '../parts/AgentPortrait.vue'
import PluginMark from '../parts/PluginMark.vue'
import Preview from '../parts/Preview.vue'
import Segments from '../parts/Segments.vue'
import UsagePanel from '../parts/UsagePanel.vue'
import BackBar from '../shell/BackBar.vue'
import { atLeast } from '../size'
import { agents, events, stats, team } from '../state'

const router = useRouter()
const roomy = atLeast(1024)
const side = ref<'log' | 'usage'>('log')
const who = ref('all')
const kind = ref<'all' | 'done' | 'problems' | 'you'>('all')
const kinds = { all: 'Everything', done: 'Finished', problems: 'Problems', you: 'You' } as const
const groups: Record<string, EventKind[]> = { done: ['done'], problems: ['fail', 'fixed', 'stop', 'restart', 'recover'], you: ['you', 'plugin', 'hire'] }
const fits = (e: Event) => (who.value === 'all' || e.by === who.value) && (kind.value === 'all' || groups[kind.value]!.includes(e.kind))
const days = computed(() => ['Today', 'Yesterday', 'Monday'].map((name, i) => ({ name, list: events.filter(e => e.day === 2 - i && fits(e)) })).filter(d => d.list.length))

const icons: Record<EventKind, { icon: object, tint: string }> = {
  done: { icon: CheckIcon, tint: 'text-green-600 dark:text-green-400' },
  fixed: { icon: WrenchIcon, tint: 'text-green-600 dark:text-green-400' },
  recover: { icon: RotateCwIcon, tint: 'text-green-600 dark:text-green-400' },
  start: { icon: PlayIcon, tint: 'text-muted-foreground' },
  ask: { icon: MessageCircleQuestionIcon, tint: 'text-yellow-600 dark:text-yellow-400' },
  stop: { icon: TimerOffIcon, tint: 'text-orange-600 dark:text-orange-400' },
  fail: { icon: TriangleAlertIcon, tint: 'text-red-600 dark:text-red-400' },
  restart: { icon: RotateCwIcon, tint: 'text-muted-foreground' },
  you: { icon: CheckIcon, tint: 'text-muted-foreground' },
  plugin: { icon: BlocksIcon, tint: 'text-muted-foreground' },
  hire: { icon: UserPlusIcon, tint: 'text-muted-foreground' },
}
const path = (e: Event) => e.to ?? (e.doc ? `/projects/landing/${e.thread}?doc=${e.doc}` : `/projects/landing/${e.thread}`)
const name = (e: Event) => e.by === 'you' ? 'You' : e.by === 'server' ? 'Server' : agents[e.by]!.name
const pluginOf = (e: Event) => e.kind === 'plugin' && e.to?.startsWith('/plugins/') ? e.to.slice(9) : ''
const hiredOf = (e: Event) => e.kind === 'hire' && e.to ? e.to.slice(9) : ''
/** Finished work shows itself. Small steps stay one line. */
const big = (e: Event) => e.kind === 'done' && !!e.doc
</script>

<template>
  <main class="flex flex-col" data-name="Activity">
    <BackBar title="Activity" />
    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto grid max-w-[80rem] gap-x-14 gap-y-10 px-4 pt-7 pb-16 md:px-8 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <Segments v-if="!roomy" v-model="side" label="Show" class="-mb-4 w-full" :options="[['log', 'What happened'], ['usage', 'Usage']]" />
        <div v-if="roomy || side === 'log'">
          <h2 class="font-semibold text-3xl tracking-tight">{{ stats.done }} tasks done this week</h2>
          <div class="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3" data-name="Filters">
            <div class="flex items-center gap-1" role="group" aria-label="Agent">
              <button v-for="a in team" :key="a" type="button" :aria-pressed="who === a" :aria-label="agents[a]!.name" :title="agents[a]!.name" :data-who="a" :class="['tap flex items-center justify-center rounded-full p-0.5 outline-none transition-opacity focus-visible:ring-[3px] focus-visible:ring-ring max-md:min-w-11', who === a ? 'ring-2 ring-foreground' : who === 'all' ? '' : 'opacity-40 hover:opacity-100']" @click="who = who === a ? 'all' : a"><AgentPortrait :agent="a" class="size-9" /></button>
            </div>
            <div class="flex flex-wrap gap-1" role="group" aria-label="Kind">
              <button v-for="(label, k) in kinds" :key="k" type="button" :aria-pressed="kind === k" :data-kind="k" :class="['tap h-8 rounded-full px-3 text-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50', kind === k ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:bg-accent hover:text-foreground']" @click="kind = k">{{ label }}</button>
            </div>
          </div>

          <section v-for="d in days" :key="d.name" class="mt-9" :data-name="d.name">
            <h3 class="font-semibold text-xl tracking-tight">{{ d.name }}</h3>
            <ol class="mt-3">
              <li v-for="(e, i) in d.list" :key="e.id" class="flex gap-4" :data-event="e.kind">
                <span class="w-11 shrink-0 pt-3.5 text-right text-muted-foreground text-xs tabular-nums max-sm:hidden">{{ e.time }}</span>
                <span class="flex shrink-0 flex-col items-center">
                  <span :class="['h-2.5 w-px', i && 'bg-border']" />
                  <AgentPortrait v-if="e.by !== 'you' && e.by !== 'server'" :agent="e.by" class="size-9" />
                  <span v-else :class="['flex size-9 items-center justify-center rounded-full', e.by === 'you' ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground']"><UserRoundIcon v-if="e.by === 'you'" class="size-4.5" /><ServerIcon v-else class="size-4.5" /></span>
                  <span :class="['w-px flex-1', i < d.list.length - 1 && 'bg-border']" />
                </span>
                <button type="button" :data-to="path(e)" class="-ml-1.5 mb-1.5 flex flex-1 items-start gap-4 rounded-lg px-2.5 py-2.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="router.push(path(e))">
                  <span class="flex-1">
                    <span class="flex items-start gap-2 text-sm"><component :is="icons[e.kind].icon" :class="['mt-0.5 size-4 shrink-0', icons[e.kind].tint]" /><span :class="['flex-1', e.kind === 'fail' || big(e) || e.kind === 'ask' ? 'font-medium' : '']">{{ e.text }}</span></span>
                    <span class="mt-0.5 block pl-6 text-muted-foreground text-xs">{{ name(e) }}<span class="sm:hidden">, {{ e.time }}</span></span>
                    <span v-if="e.more" class="mt-1.5 block max-w-lg pl-6 text-muted-foreground text-sm">{{ e.more }}</span>
                  </span>
                  <Preview v-if="big(e)" flat :doc="e.doc as DocId" class="aspect-[16/10] w-40 shrink-0 rounded-md max-sm:w-24" />
                  <PluginMark v-else-if="pluginOf(e)" :id="pluginOf(e)" class="size-10" />
                  <AgentPortrait v-else-if="hiredOf(e)" :agent="hiredOf(e)" class="size-10" />
                </button>
              </li>
            </ol>
          </section>
          <div v-if="!days.length" class="flex flex-col items-center gap-4 py-24 text-muted-foreground"><FilterXIcon class="size-7" /><p>Nothing like that this week.</p><Button variant="outline" size="sm" @click="who = 'all'; kind = 'all'">Show everything</Button></div>
        </div>

        <aside v-if="roomy || side === 'usage'"><div class="sticky top-7 rounded-2xl p-5 ring-1 ring-border"><UsagePanel v-model:agent="who" /></div></aside>
      </div>
    </div>
  </main>
</template>
