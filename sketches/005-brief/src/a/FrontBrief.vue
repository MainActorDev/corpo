<script setup lang="ts">
import type { Slot } from '../state'
import type { BriefsAnswer } from '../../../../server/src/api-types.ts'
import { ArrowLeftIcon, ArrowRightIcon, ChevronDownIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import NotFound from '@web/parts/NotFound.vue'
import Segments from '@web/parts/Segments.vue'
import { announce } from '@web/state/announce'
import { dayName } from '@web/state/format'
import { useAnswer } from '@web/state/live'
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BriefRow from '../parts/BriefRow.vue'
import BriefText from '../parts/BriefText.vue'
import RunLine from '../parts/RunLine.vue'
import TodayNotice from '../parts/TodayNotice.vue'
import { briefAt } from '../place'
import { lateWord } from '../state'

/** The bar over the brief goes one brief back or forward, and its middle opens the list. The address names the brief, so the way back of the browser works too. */
const props = defineProps<{ slots: Slot[] }>()
const emit = defineEmits<{ moved: [] }>()
const route = useRoute()
const router = useRouter()
const wanted = computed(() => typeof route.query.brief === 'string' ? route.query.brief : '')
const picked = computed(() => props.slots.find(s => s.briefs.some(b => b.id === wanted.value) || wanted.value === `today-${s.project.id}`) ?? props.slots[0]!)
/** Today has the first place, also while there is no brief. */
const places = computed(() => [...picked.value.today ? [] : [null], ...picked.value.briefs])
const at = computed(() => !wanted.value || wanted.value.startsWith('today-') ? 0 : places.value.findIndex(b => b?.id === wanted.value))
const brief = computed(() => places.value[at.value] ?? null)
const answer = useAnswer<BriefsAnswer>(() => `/api/projects/${picked.value.project.id}/briefs`)
const late = computed(() => lateWord(picked.value.schedule?.runs.find(r => r.task?.taskId === brief.value?.taskId)))
const addressOf = (i: number) => { const b = places.value[i]; return b && i ? briefAt(b.id) : picked.value === props.slots[0] ? '/' : `/?brief=today-${picked.value.project.id}` }
const go = (i: number) => i >= 0 && i < places.value.length && router.push(addressOf(i))
const project = computed({ get: () => picked.value.project.id, set: id => void router.push(id === props.slots[0]!.project.id ? '/' : `/?brief=today-${id}`) })
watch(() => brief.value?.id, () => { emit('moved'); announce(brief.value ? `${dayName(brief.value.day)}: ${brief.value.title}` : 'Today') })
const step = 'max-md:px-0 aria-disabled:cursor-default aria-disabled:opacity-40'
</script>

<template>
  <div>
    <nav class="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b bg-inset px-2.5 py-1.5 max-md:px-1.5" aria-label="Briefs" data-brief-bar>
      <Segments v-if="slots.length > 1" v-model="project" label="Project of the brief" :options="slots.map(s => [s.project.id, s.project.name] as const)" class="max-md:w-full [&>button]:max-w-60 [&>button]:shrink" data-brief-projects />
      <div class="flex flex-1 items-center gap-1">
        <!-- A button at its end keeps the focus, so it is only marked as off. -->
        <Button variant="ghost" size="sm" :class="step" :aria-disabled="at < 0 || at >= places.length - 1 || undefined" aria-label="One brief back" data-older @click="at >= 0 && go(at + 1)"><ArrowLeftIcon /><span class="max-md:hidden">Older</span></Button>
        <DropdownMenu>
          <DropdownMenuTrigger class="tap flex h-7 items-center gap-1.5 rounded-md px-2.5 font-medium text-[13px] outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 max-md:flex-1 max-md:justify-center" aria-label="All briefs" data-all-briefs>{{ at === 0 ? 'Today' : brief ? dayName(brief.day) : 'All briefs' }}<ChevronDownIcon class="size-3.5 text-muted-foreground" /></DropdownMenuTrigger>
          <DropdownMenuContent align="start" class="w-80 max-w-[calc(100vw-1rem)]" data-brief-list>
            <DropdownMenuItem v-for="(b, i) in places" :key="b?.id ?? 'today'" :class="i === at && 'bg-foreground/[0.07]'" :aria-current="i === at || undefined" :data-brief-row="b?.id ?? 'today'" @select="go(i)"><BriefRow v-if="b" :brief="b" /><span v-else class="text-[13px]">Today, no brief yet</span></DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="sm" :class="step" :aria-disabled="at <= 0 || undefined" aria-label="One brief forward" data-newer @click="at > 0 && go(at - 1)"><span class="max-md:hidden">Newer</span><ArrowRightIcon /></Button>
      </div>
    </nav>
    <NotFound v-if="at < 0" what="There is no such brief." to="/" back="Open the brief of today" />
    <template v-else-if="brief && answer.data"><BriefText :key="brief.id" :brief="brief" :answer="answer.data" look="front" :late="late" :project="slots.length > 1 ? picked.project.name : undefined" /><RunLine :brief="brief" :schedule="picked.schedule" /></template>
    <TodayNotice v-else-if="!brief" :key="picked.project.id" :slot_="picked" :named="slots.length > 1" />
  </div>
</template>
