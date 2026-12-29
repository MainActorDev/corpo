<script setup lang="ts">
import type { Access } from '../state'
import { CheckCircleIcon, EyeIcon, GlobeIcon, PencilIcon, PlayIcon, PlusIcon, SendIcon, ShieldCheckIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref } from 'vue'
import AgentPortrait from '../parts/AgentPortrait.vue'
import { deptColour } from '../parts/looks'
import PluginMark from '../parts/PluginMark.vue'
import Toggle from '../parts/Toggle.vue'
import BackBar from '../shell/BackBar.vue'
import { agents, allow, answerAccess, events, install, plugin, plugins, removePlugin, team } from '../state'

const props = defineProps<{ id: string }>()
const p = computed(() => plugin(props.id) ?? plugins[0]!)
const icons: Record<Access['kind'], object> = { read: EyeIcon, write: PencilIcon, send: SendIcon, web: GlobeIcon, run: PlayIcon }
const fresh = ref(false)
const answered = ref('')
const removing = ref(false)
const who = ref<HTMLElement | null>(null)
const changes = computed(() => events.filter(e => e.to === `/plugins/${p.value.id}`).slice(0, 4))
async function add() {
  install(p.value.id)
  fresh.value = true
  await nextTick()
  who.value?.focus()
}
function answer(yes: boolean) {
  answered.value = yes ? 'New access allowed' : 'It stays as it was'
  answerAccess(p.value.id, yes)
}
function remove() {
  removePlugin(p.value.id)
  removing.value = false
  fresh.value = false
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
</script>

<template>
  <main class="flex flex-col" data-name="Plugin">
    <BackBar :title="p.name" back="/plugins" back-name="Back to Plugins" />
    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto max-w-[70rem] px-4 pt-4 pb-16 md:px-8 md:pt-6">
        <header class="flex items-center gap-10 overflow-hidden rounded-2xl p-8 text-[#1c1714] max-md:flex-col max-md:items-start max-md:gap-5 max-md:p-6" :style="{ background: deptColour[p.dept] }" data-name="About">
          <span class="shrink-0 overflow-hidden rounded-3xl shadow-lg max-md:rounded-xl"><PluginMark :id="p.id" class="size-36 max-md:size-20" /></span>
          <div class="flex-1">
            <p class="font-medium text-sm">{{ p.dept === 'Everyone' ? 'For everyone' : p.dept }}, version {{ p.version }}</p>
            <h2 class="mt-1 font-semibold text-4xl tracking-tight max-md:text-3xl">{{ p.name }}</h2>
            <p class="mt-3 max-w-xl text-balance text-lg leading-snug max-md:text-base">{{ p.about }}</p>
            <Button v-if="!p.installed" size="lg" class="mt-6" data-go="plugin-installed" @click="add">Install</Button>
            <p v-else class="mt-5 flex items-center gap-2 font-medium text-sm"><CheckCircleIcon class="size-4" />Installed</p>
          </div>
        </header>

        <section v-if="p.installed && p.wants" class="mt-8 grid gap-x-12 gap-y-6 rounded-2xl p-7 shadow-md ring-1 ring-border md:grid-cols-2 max-md:p-5" data-name="New access" data-wants>
          <div><h3 class="text-balance font-semibold text-2xl leading-tight tracking-tight">It asks for new access</h3><p class="mt-2 text-muted-foreground">{{ p.wants.why }} Until you answer, version {{ p.version }} keeps running with the access below.</p></div>
          <div>
            <ul class="space-y-3"><li v-for="x in p.wants.access" :key="x.text" class="flex items-center gap-3 font-medium"><span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted"><component :is="icons[x.kind]" class="size-4" /></span><span class="flex-1">{{ x.text }}</span><span class="flex items-center gap-1 text-muted-foreground text-xs"><PlusIcon class="size-3.5" />New</span></li></ul>
            <div class="mt-6 flex flex-wrap gap-2"><Button @click="answer(true)">Allow and update</Button><Button variant="ghost" @click="answer(false)">Keep it as it is</Button></div>
          </div>
        </section>
        <p v-else-if="answered" role="status" class="mt-6 flex items-center gap-2 font-medium"><CheckCircleIcon class="size-5 text-green-600 dark:text-green-400" />{{ answered }}</p>

        <div class="mt-10 grid gap-x-16 gap-y-10 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section data-name="Agents">
            <h3 ref="who" tabindex="-1" class="font-semibold text-xl tracking-tight outline-none">{{ fresh ? 'Installed. Which agents may use it?' : 'Agents that may use it' }}</h3>
            <p v-if="!p.installed" class="mt-2 text-muted-foreground">You choose them after you install it.</p>
            <p v-else-if="!p.allowed.length" class="mt-2 text-muted-foreground" role="status" data-none>No agent can use it yet.</p>
            <ul v-if="p.installed" class="mt-3 divide-y">
              <li v-for="a in team" :key="a" class="flex min-h-16 items-center gap-4"><AgentPortrait :agent="a" :class="['size-11 transition-opacity', !p.allowed.includes(a) && 'opacity-45']" /><span class="flex-1"><span class="block font-medium">{{ agents[a]!.name }}</span><span class="block text-muted-foreground text-sm">{{ agents[a]!.dept }}</span></span><Toggle :model-value="p.allowed.includes(a)" :label="`Let the ${agents[a]!.name} use ${p.name}`" @update:model-value="v => allow(p.id, a, v)" /></li>
            </ul>
            <div v-else class="-space-x-3 mt-5 flex opacity-45"><AgentPortrait v-for="a in team" :key="a" :agent="a" class="size-14 ring-4 ring-background" /></div>
          </section>

          <div class="space-y-10">
            <section data-name="Access">
              <h3 class="font-semibold text-xl tracking-tight">{{ p.installed ? 'It can' : 'It will be able to' }}</h3>
              <ul class="mt-4 space-y-3.5"><li v-for="x in p.access" :key="x.text" class="flex items-center gap-3"><span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted"><component :is="icons[x.kind]" class="size-4" /></span>{{ x.text }}</li></ul>
              <p class="mt-5 flex gap-2 text-muted-foreground text-sm"><ShieldCheckIcon class="mt-0.5 size-4 shrink-0" />Nothing else. It asks you before it gets more.</p>
            </section>
            <section v-if="changes.length" class="border-t pt-7" data-name="Changes">
              <h3 class="font-semibold">Changes</h3>
              <ul class="mt-3 space-y-2.5 text-sm"><li v-for="e in changes" :key="e.id" class="flex gap-3"><span class="w-10 shrink-0 text-muted-foreground tabular-nums">{{ e.time }}</span><span class="flex-1">You {{ lower(e.text) }}</span></li></ul>
            </section>
            <section v-if="p.installed" class="border-t pt-6" data-name="Remove">
              <template v-if="removing"><p class="font-medium">Remove {{ p.name }}?</p><p class="mt-1 text-muted-foreground text-sm">{{ p.allowed.length ? `${p.allowed.length} ${p.allowed.length === 1 ? 'agent loses' : 'agents lose'} it.` : 'No agent uses it.' }} Files it made stay.</p><div class="mt-3 flex gap-2"><Button size="sm" variant="destructive" @click="remove">Remove</Button><Button size="sm" variant="ghost" @click="removing = false">Cancel</Button></div></template>
              <Button v-else variant="ghost" size="sm" class="-ml-3 text-muted-foreground" @click="removing = true">Remove this plugin</Button>
            </section>
          </div>
        </div>
      </div>
    </div>
  </main>
</template>
