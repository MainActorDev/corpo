<script setup lang="ts">
import type { AgentId, Event, EventKind, ThreadId } from '../state'
import { ArrowRightIcon, BlocksIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, MessageCircleQuestionIcon, PlayIcon, RotateCwIcon, ServerIcon, TimerOffIcon, UserPlusIcon, UserRoundIcon, XIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { computed, ref } from 'vue'
import Preview from '../parts/Preview.vue'
import RoleMark from '../parts/RoleMark.vue'
import RunId from '../parts/run/RunId.vue'
import Segments from '../parts/Segments.vue'
import UsagePanel from '../parts/UsagePanel.vue'
import BackBar from '../shell/BackBar.vue'
import { atLeast, phone } from '../size'
import { actionOf, agents, count, docs, elapsedOf, events, factsOf, paths, plugin, projectName, span, stats, team, threads } from '../state'

const roomy = atLeast(1024)
const side = ref<'log' | 'usage'>('log')
const who = ref('all')
type Kind = 'all' | 'runs' | 'done' | 'problems' | 'you'
const kind = ref<Kind>('all')
const kinds = [['all', 'All'], ['runs', 'Runs'], ['done', 'Finished'], ['problems', 'Problems'], ['you', 'You']] as const
const groups: Record<string, EventKind[]> = { runs: ['start', 'done', 'ask', 'stop'], done: ['done'], problems: ['fail', 'fixed', 'stop', 'restart', 'recover'], you: ['you', 'plugin', 'hire'] }
const byKind = (e: Event, k: string) => k === 'all' || groups[k]!.includes(e.kind)
const byWho = (e: Event) => who.value === 'all' || e.by === who.value
const days = computed(() => ['Today', 'Tuesday', 'Monday'].map((name, i) => ({ name, date: ['30 Dec', '29 Dec', '28 Dec'][i]!, list: events.filter(e => e.day === 2 - i && byKind(e, kind.value) && byWho(e)) })).filter(d => d.list.length))
const shown = computed(() => days.value.reduce((n, d) => n + d.list.length, 0))
const open = ref<number | null>(null)

const icons: Record<EventKind, { icon: object, tint: string, word: string }> = {
  done: { icon: CheckIcon, tint: 'text-ok', word: 'ok' },
  fixed: { icon: CheckIcon, tint: 'text-ok', word: 'fixed' },
  recover: { icon: CheckIcon, tint: 'text-ok', word: 'ok' },
  start: { icon: PlayIcon, tint: 'text-muted-foreground', word: 'started' },
  ask: { icon: MessageCircleQuestionIcon, tint: 'text-ask', word: 'needs you' },
  stop: { icon: TimerOffIcon, tint: 'text-ask', word: 'stopped' },
  fail: { icon: XIcon, tint: 'text-bad', word: 'failed' },
  restart: { icon: RotateCwIcon, tint: 'text-muted-foreground', word: 'restart' },
  you: { icon: CheckIcon, tint: 'text-muted-foreground', word: 'saved' },
  plugin: { icon: BlocksIcon, tint: 'text-muted-foreground', word: 'saved' },
  hire: { icon: UserPlusIcon, tint: 'text-muted-foreground', word: 'saved' },
}
const look = (e: Event) => e.kind === 'stop' && e.by === 'you' ? { ...icons.stop, tint: 'text-muted-foreground' } : icons[e.kind]
const path = (e: Event) => e.to ?? (e.doc ? `/projects/landing/${e.thread}?doc=${e.doc}` : `/projects/landing/${e.thread}`)
const name = (e: Event) => e.by === 'you' ? 'You' : e.by === 'server' ? 'Server' : agents[e.by]!.name
function target(e: Event) {
  if (e.thread)
    return e.doc ? paths[e.doc] ?? docs[e.doc].title : threads[e.thread].title
  const [, area, id = ''] = (e.to ?? '').split('/')
  return area === 'company' ? agents[id]?.name ?? 'Company' : area === 'plugins' ? plugin(id)?.name ?? 'Plugins' : area === 'settings' ? id : projectName(id)
}
const started = (e: Event) => e.thread && elapsedOf(e.thread) > 0
const facts = (t: ThreadId) => { const f = factsOf(t); return [['time', span(f.seconds)], ['tokens in', count(f.input)], ['tokens out', count(f.output)], ['tool calls', String(f.calls)], ['failed', String(f.failed)]] }
const actors = computed(() => ['all', 'you', 'server', ...team])
const actor = (a: string) => a === 'all' ? 'Everyone' : a === 'you' ? 'You' : a === 'server' ? 'Server' : agents[a as AgentId]!.name
</script>

<template>
  <main class="flex flex-col" data-name="Activity">
    <BackBar title="Activity" />
    <div v-if="!roomy" class="flex shrink-0 border-b px-3 py-1.5"><Segments v-model="side" label="Show" :options="[['log', 'What happened'], ['usage', 'Usage']]" /></div>
    <div class="flex min-h-0 flex-1">
      <div v-if="roomy || side === 'log'" class="flex flex-1 flex-col" data-name="Log">
        <div class="flex min-h-10 shrink-0 flex-wrap items-center gap-x-2 border-b px-2.5 max-md:py-1" data-name="Filters">
          <Segments v-model="kind" label="Kind" :options="kinds"><template #default="{ id }"><span class="data text-muted-foreground max-sm:hidden">{{ events.filter(e => byKind(e, id) && byWho(e)).length }}</span></template></Segments>
          <DropdownMenu>
            <DropdownMenuTrigger class="tap flex h-6 items-center gap-1.5 rounded-sm px-2 text-[13px] outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring md:border-l md:rounded-l-none" aria-label="Filter by who did it" data-who><RoleMark v-if="who in agents" :agent="who" class="size-4" />{{ actor(who) }}<ChevronDownIcon class="size-3.5 text-muted-foreground" /></DropdownMenuTrigger>
            <DropdownMenuContent align="start" class="w-52"><DropdownMenuItem v-for="a in actors" :key="a" @select="who = a"><RoleMark v-if="a in agents" :agent="a" class="size-4.5" /><UserRoundIcon v-else-if="a === 'you'" class="mx-0.5" /><ServerIcon v-else-if="a === 'server'" class="mx-0.5" /><span class="flex-1">{{ actor(a) }}</span><CheckIcon v-if="who === a" /></DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
          <p v-if="!phone" class="ml-auto pr-1.5 text-muted-foreground text-xs">{{ stats.done }} tasks done this week</p>
        </div>
        <div class="flex-1 overflow-y-auto">
          <p v-if="phone" class="border-b px-4 py-2 text-muted-foreground text-xs">{{ stats.done }} tasks done this week</p>
          <table v-if="days.length" class="rows">
            <thead><tr><th class="w-8 max-sm:hidden"><span class="sr-only">Details</span></th><th>Time</th><th class="max-md:hidden">Who</th><th class="max-xl:hidden">Action</th><th>What happened, and to what</th><th class="max-sm:hidden">Run</th><th class="max-sm:hidden">Result</th></tr></thead>
            <tbody v-for="d in days" :key="d.name" :data-name="d.name">
              <tr class="bg-inset"><td colspan="7" class="h-7! text-xs"><span class="font-medium">{{ d.name }}</span><span class="data ml-2 text-muted-foreground">{{ d.date }}, {{ d.list.length }}</span></td></tr>
              <template v-for="e in d.list" :key="e.id">
                <tr :data-event="e.kind" :class="['cursor-pointer max-md:h-12', e.kind === 'fail' && 'bg-bad/[0.07] hover:bg-bad/10!', open === e.id && 'bg-foreground/[0.035]']" @click="open = open === e.id ? null : e.id">
                  <td class="max-sm:hidden"><button type="button" :aria-expanded="open === e.id" :aria-label="`Details: ${e.text}`" class="tap flex size-6 items-center justify-center rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring" @click.stop="open = open === e.id ? null : e.id"><ChevronRightIcon :class="['size-3.5 transition-transform', open === e.id && 'rotate-90']" /></button></td>
                  <td class="data text-muted-foreground">{{ e.time }}</td>
                  <td class="max-md:hidden"><span class="flex items-center gap-2"><RoleMark v-if="e.by in agents" :agent="e.by" class="size-4.5" /><UserRoundIcon v-else-if="e.by === 'you'" class="mx-0.5 size-3.5 text-muted-foreground" /><ServerIcon v-else class="mx-0.5 size-3.5 text-muted-foreground" />{{ name(e) }}</span></td>
                  <td class="data text-muted-foreground max-xl:hidden">{{ actionOf(e) }}</td>
                  <td class="w-full max-w-0"><span class="flex items-center gap-2"><component :is="look(e).icon" :class="['size-3.5 shrink-0 sm:hidden', look(e).tint]" /><span class="truncate">{{ e.text }}<span v-if="!e.text.includes(target(e))" :class="['ml-2.5 text-muted-foreground max-lg:hidden', e.doc && 'data']">{{ target(e) }}</span></span></span></td>
                  <td class="max-sm:hidden"><RunId v-if="started(e)" :thread="e.thread!" /></td>
                  <td class="max-sm:hidden"><span class="flex items-center gap-1.5 text-xs"><component :is="look(e).icon" :class="['size-3.5', look(e).tint]" /><span :class="e.kind === 'fail' ? 'text-bad' : 'text-muted-foreground'">{{ look(e).word }}</span></span></td>
                </tr>
                <tr v-if="open === e.id" class="border-t-0! bg-foreground/[0.035]" data-details>
                  <td colspan="7" class="whitespace-normal! pb-3">
                    <div class="flex flex-wrap items-start gap-x-6 gap-y-3 sm:pl-9">
                      <Preview v-if="e.doc" :doc="e.doc" flat class="aspect-[16/10] w-56" />
                      <div class="min-w-64 flex-1 space-y-2">
                        <p class="max-w-xl leading-5">{{ e.more ?? `${name(e)}, ${target(e)}.` }}</p>
                        <dl v-if="started(e)" class="data flex flex-wrap gap-x-5"><div v-for="[k, v] in facts(e.thread!)" :key="k" class="flex gap-2"><dt class="text-muted-foreground">{{ k }}</dt><dd>{{ v }}</dd></div></dl>
                        <Button size="sm" variant="outline" v-to="path(e)">{{ e.doc ? 'Open the file' : e.thread ? 'Open the thread' : 'Open' }}<ArrowRightIcon class="size-3.5" /></Button>
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
          <div v-else class="flex flex-col items-center gap-3 py-20 text-[13px] text-muted-foreground"><p>Nothing like that this week.</p><Button variant="outline" size="sm" @click="who = 'all'; kind = 'all'">Show everything</Button></div>
          <p v-if="shown" class="border-t px-4 py-3 text-muted-foreground text-xs">End of this week. Older entries are kept for 90 days.</p>
        </div>
      </div>
      <aside v-if="roomy || side === 'usage'" class="shrink-0 overflow-y-auto max-lg:flex-1 lg:w-80 lg:border-l"><UsagePanel v-model:agent="who" /></aside>
    </div>
  </main>
</template>
