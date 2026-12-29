<script setup lang="ts">
import type { AgentId } from '../state'
import { CheckIcon, PencilIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, nextTick, ref } from 'vue'
import AgentDesk from '../parts/AgentDesk.vue'
import AgentPortrait from '../parts/AgentPortrait.vue'
import { colourOf } from '../parts/looks'
import PluginMark from '../parts/PluginMark.vue'
import Preview from '../parts/Preview.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import Stepper from '../parts/Stepper.vue'
import Toggle from '../parts/Toggle.vue'
import BackBar from '../shell/BackBar.vue'
import { agentNow, agents, allow, docs, editAgent, installed, pluginsOf, threadList, threads } from '../state'
import { useRouter } from 'vue-router'

const props = defineProps<{ agent: string }>()
const router = useRouter()
const id = computed<AgentId>(() => props.agent in agents && props.agent !== 'coordinator' ? props.agent : 'researcher')
const a = computed(() => agents[id.value]!)
const now = computed(() => agentNow(id.value))
const thread = computed(() => now.value.thread && threads[now.value.thread])
const past = computed(() => threadList.value.filter(t => t.agent === id.value && t.status === 'done' && t.result))
const minutes = computed(() => threadList.value.filter(t => t.agent === id.value).reduce((sum, t) => sum + t.used, 0))

const editing = ref(false)
const draft = ref('')
const box = ref<HTMLElement | null>(null)
function edit() {
  draft.value = a.value.instructions
  editing.value = true
  nextTick(() => box.value?.querySelector('textarea')?.focus())
}
function save() {
  editAgent(id.value, { instructions: draft.value.trim() }, 'the instructions')
  editing.value = false
}
const adding = ref(false)
const shown = ref(pluginsOf(id.value).map(p => p.id))
const list = computed(() => installed.value.filter(p => adding.value || shown.value.includes(p.id)))
const rest = computed(() => installed.value.length - list.value.length)
</script>

<template>
  <main class="flex flex-col" data-name="Agent profile">
    <BackBar :title="a.name" back="/company" back-name="Back to Company" />
    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[76rem] px-4 pt-4 pb-16 md:px-8 md:pt-6">
        <header class="relative flex min-h-64 items-end overflow-hidden rounded-2xl text-[#1c1714] max-sm:flex-col max-sm:items-stretch max-sm:rounded-none max-sm:bg-transparent!" :style="{ background: colourOf(id) }" data-name="Portrait">
          <div class="flex w-80 shrink-0 items-end justify-center self-stretch max-lg:w-60 max-sm:w-full max-sm:rounded-2xl max-sm:pt-5" :style="{ background: colourOf(id) }"><AgentPortrait :agent="id" bust class="h-60 w-60 max-sm:size-44" /></div>
          <div class="flex-1 self-center py-8 pr-8 max-sm:p-0 max-sm:pt-5 max-sm:text-foreground">
            <p class="font-medium text-sm">{{ a.dept }}</p>
            <h2 class="mt-1 text-balance font-semibold text-4xl leading-none tracking-tight max-sm:text-3xl">{{ a.name }}</h2>
            <p class="mt-3 max-w-md text-balance text-lg leading-snug max-sm:text-base">{{ a.line }}</p>
            <div class="mt-5 flex flex-wrap items-center gap-3"><Button v-to="'/projects/landing'">Give it a task</Button></div>
          </div>
          <dl class="flex shrink-0 gap-10 self-center pr-12 max-lg:hidden" data-name="This week">
            <div class="flex flex-col-reverse"><dt class="mt-2 text-sm">min this week</dt><dd class="font-semibold text-5xl tabular-nums leading-none tracking-tight">{{ minutes }}</dd></div>
            <div class="flex flex-col-reverse"><dt class="mt-2 text-sm">{{ past.length === 1 ? 'task' : 'tasks' }} done</dt><dd class="font-semibold text-5xl tabular-nums leading-none tracking-tight">{{ past.length }}</dd></div>
          </dl>
        </header>

        <div class="mt-9 grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_23rem]">
          <div>
            <section data-name="Current work">
              <div class="flex items-center gap-3"><h3 class="flex-1 font-semibold text-xl tracking-tight">{{ thread ? thread.title : now.status === 'free' ? 'Free for work' : now.text }}</h3><StatusLabel :status="now.status" /></div>
              <p v-if="thread" class="mt-1 text-muted-foreground text-sm tabular-nums">{{ thread.status === 'waiting' ? thread.waitsFor : `${thread.used} min used, ${thread.limit} min limit` }}</p>
              <div v-if="thread && thread.status !== 'waiting'" class="mt-4"><AgentDesk :agent="id" large /></div>
              <p v-else-if="!thread" class="mt-2 text-muted-foreground">Name it with @ in a project chat and say what you need.</p>
            </section>
            <section v-if="past.length" class="mt-11" data-name="Past work">
              <h3 class="font-semibold text-xl tracking-tight">Past work</h3>
              <div class="mt-4 grid grid-cols-2 gap-x-5 gap-y-6">
                <figure v-for="(t, i) in past" :key="t.id" :class="past.length % 2 && i === 0 ? 'col-span-2' : ''"><Preview :doc="t.result!" :data-to="`/projects/landing/files?doc=${t.result}`" :class="past.length % 2 && i === 0 ? 'aspect-[2/1]' : 'aspect-[4/3]'" @open="router.push(`/projects/landing/files?doc=${t.result}`)" /><figcaption class="mt-2.5 flex gap-2 text-sm"><span class="flex-1 truncate font-medium">{{ docs[t.result!].title }}</span><span class="shrink-0 text-muted-foreground max-sm:hidden">{{ t.time.includes(':') && t.time > '12' ? 'Yesterday' : t.time.includes(':') ? `Today, ${t.time}` : t.time }}</span></figcaption></figure>
              </div>
            </section>
          </div>

          <aside class="space-y-9">
            <section ref="box" data-name="Instructions" data-instructions>
              <div class="flex h-8 items-center"><h3 class="flex-1 font-semibold">Instructions</h3><Button v-if="!editing" size="sm" variant="ghost" @click="edit"><PencilIcon />Edit</Button></div>
              <template v-if="editing">
                <Textarea v-model="draft" class="mt-2 min-h-48 leading-relaxed" aria-label="Instructions" />
                <div class="mt-3 flex gap-2"><Button size="sm" :disabled="!draft.trim()" @click="save">Save</Button><Button size="sm" variant="ghost" @click="editing = false">Cancel</Button></div>
              </template>
              <p v-for="(p, i) in a.instructions.split(/\n+/)" v-else :key="i" class="mt-2 leading-relaxed">{{ p }}</p>
            </section>

            <section class="border-t pt-7" data-name="Plugins" data-agent-plugins>
              <h3 class="font-semibold">Plugins it may use</h3>
              <ul class="mt-3 space-y-1">
                <li v-for="p in list" :key="p.id" class="flex min-h-14 items-center gap-3" :data-has="p.allowed.includes(id) ? p.id : undefined">
                  <RouterLink :to="`/plugins/${p.id}`" class="tap flex flex-1 items-center gap-3 rounded-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><PluginMark :id="p.id" class="size-10" /><span class="flex-1"><span class="block font-medium text-sm">{{ p.name }}</span><span class="block text-balance text-muted-foreground text-xs">{{ p.may }}</span></span></RouterLink>
                  <Toggle :model-value="p.allowed.includes(id)" :label="`Let the ${a.name} use ${p.name}`" @update:model-value="v => { if (!shown.includes(p.id)) shown.push(p.id); allow(p.id, id, v) }" />
                </li>
              </ul>
              <Button v-if="rest > 0" size="sm" variant="ghost" class="-ml-2.5 mt-2 text-muted-foreground" @click="adding = true"><PlusIcon />Give another plugin</Button>
            </section>

            <section class="border-t pt-7" data-name="Limits">
              <h3 class="font-semibold">Limits</h3>
              <div class="mt-3 flex items-center justify-between gap-3"><span class="text-sm">Time for one task</span><Stepper label="Time for one task" :model-value="a.perTask" @update:model-value="v => editAgent(id, { perTask: v }, 'the task limit')" /></div>
              <div class="mt-3 flex items-center justify-between gap-3"><span class="text-sm">Time for one day</span><Stepper label="Time for one day" :step="15" :min="15" :model-value="a.perDay" @update:model-value="v => editAgent(id, { perDay: v }, 'the day limit')" /></div>
              <p class="mt-6 font-medium text-sm">It asks you first</p>
              <ul class="mt-2 space-y-1.5 text-muted-foreground text-sm"><li v-for="t in a.asks" :key="t" class="flex gap-2"><CheckIcon class="mt-0.5 size-4 shrink-0" />{{ t }}</li></ul>
            </section>
          </aside>
        </div>
      </div>
    </div>
  </main>
</template>
