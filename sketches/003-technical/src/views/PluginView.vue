<script setup lang="ts">
import { CheckCircleIcon, HandIcon, PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, ref } from 'vue'
import { accessIcons } from '../parts/access'
import Head from '../parts/Head.vue'
import { lookOfPermission } from '../parts/permissions'
import PluginMark from '../parts/PluginMark.vue'
import RoleMark from '../parts/RoleMark.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import Toggle from '../parts/Toggle.vue'
import BackBar from '../shell/BackBar.vue'
import { agents, allow, answerAccess, events, install, plugin, plugins, pluginTools, removePlugin, team } from '../state'

const props = defineProps<{ id: string }>()
const p = computed(() => plugin(props.id) ?? plugins[0]!)
const tools = computed(() => pluginTools[p.value.id]!)
const facts = computed(() => [['Version', p.value.version], ['Publisher', p.value.publisher], ['Updated', p.value.updated], ['Size', p.value.size]])
/** Where it runs. The network follows from what it may do. */
const room = computed(() => {
  const has = (k: string) => p.value.access.some(a => a.kind === k)
  return [['runs in', 'its own container'], ['network', has('web') ? 'public web, over https' : has('send') ? 'outgoing mail only' : 'none'], ['memory', has('run') ? 'up to 2 GB' : 'up to 256 MB'], ['disk', has('run') ? 'up to 2 GB' : 'up to 100 MB'], ['package', `${p.value.id}@${p.value.version}`], ['signed by', p.value.publisher]]
})
const fact = 'flex min-h-9 items-center gap-3 px-4 text-[13px] max-md:min-h-11'
const fresh = ref(false)
const answered = ref('')
const removing = ref(false)
const who = ref<HTMLElement | null>(null)
const changes = computed(() => events.filter(e => e.to === `/plugins/${p.value.id}`).slice(0, 6))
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
    <div class="@container flex-1 overflow-y-auto">
      <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3" data-name="About">
        <PluginMark :id="p.id" class="size-10" />
        <div class="min-w-56 flex-1"><h2 class="flex items-center gap-3 font-semibold text-lg leading-6 tracking-tight">{{ p.name }}<StatusLabel v-if="p.installed" status="ok" word="Installed" class="font-normal tracking-normal" /></h2><p class="max-w-2xl text-[13px] text-muted-foreground leading-5">{{ p.about }}</p></div>
        <dl class="flex divide-x max-md:order-last max-md:w-full max-md:justify-between" aria-label="Facts"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 max-md:px-2.5 max-md:last:pr-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[13px]!">{{ v }}</dd></div></dl>
        <Button v-if="!p.installed" data-go="plugin-installed" @click="add">Install</Button>
      </header>

      <section v-if="p.installed && p.wants" class="border-b bg-ask/[0.06]" data-name="New access" data-wants>
        <div class="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 pt-3 pb-2"><div class="min-w-64 flex-1"><h3 class="flex items-center gap-2 font-semibold text-base"><HandIcon class="size-4 text-ask" />It asks for new access</h3><p class="mt-0.5 text-[13px] text-muted-foreground">{{ p.wants.why }} Until you answer, version <span class="data">{{ p.version }}</span> keeps running with the access below.</p></div><div class="flex gap-2"><Button @click="answer(true)">Allow and update</Button><Button variant="outline" @click="answer(false)">Keep it as it is</Button></div></div>
        <ul class="pb-2"><li v-for="x in p.wants.access" :key="x.text" :class="fact"><PlusIcon class="size-3.5 text-ask" /><span class="data w-12 text-muted-foreground">{{ x.kind }}</span><span class="font-medium">{{ x.text }}</span><span class="data ml-auto text-muted-foreground">new in {{ p.wants.version }}</span></li></ul>
      </section>
      <p v-else-if="answered" role="status" class="flex min-h-11 items-center gap-2 border-b px-4 font-medium text-[13px]"><CheckCircleIcon class="size-4 text-ok" />{{ answered }}</p>

      <div class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="@4xl:border-r">
          <section data-name="Access">
            <Head as="h3" :title="p.installed ? 'It can' : 'It will be able to'" :count="p.access.length" note="Nothing else. It asks you before it gets more." />
            <ul class="divide-y divide-border/60 border-t"><li v-for="x in p.access" :key="x.text" :class="fact"><component :is="accessIcons[x.kind]" class="size-3.5 text-muted-foreground" /><span class="data w-12 text-muted-foreground">{{ x.kind }}</span>{{ x.text }}</li></ul>
          </section>
          <section class="border-t" data-name="Tools">
            <Head as="h3" title="Tools it adds" :count="tools.length" />
            <table class="rows">
              <thead><tr><th>Tool</th><th>Where</th><th>At first</th></tr></thead>
              <tbody><tr v-for="r in tools" :key="r.tool"><td class="data">{{ r.tool }}</td><td class="data w-full text-muted-foreground">{{ r.scope }}</td><td><span class="flex items-center gap-1.5"><component :is="lookOfPermission(r.permission).icon" :class="['size-3.5', lookOfPermission(r.permission).tint]" />{{ lookOfPermission(r.permission).word }}</span></td></tr></tbody>
            </table>
          </section>
          <section class="border-t pb-2" data-name="Where it runs">
            <Head as="h3" title="Where it runs" />
            <dl class="data grid gap-x-6 border-t pt-1.5 sm:grid-cols-2"><div v-for="[k, v] in room" :key="k" class="flex min-h-7 items-center px-4"><dt class="w-24 text-muted-foreground">{{ k }}</dt><dd>{{ v }}</dd></div></dl>
          </section>
          <section v-if="changes.length" class="border-t" data-name="Changes">
            <Head as="h3" title="Changes" :count="changes.length" />
            <ul class="divide-y divide-border/60 border-t"><li v-for="e in changes" :key="e.id" :class="fact"><span class="data text-muted-foreground">{{ e.time }}</span><span>You {{ lower(e.text) }}</span></li></ul>
          </section>
          <section v-if="p.installed" class="border-t px-4 py-3" data-name="Remove">
            <div v-if="removing" class="flex flex-wrap items-center gap-x-4 gap-y-2"><p class="min-w-56 flex-1 text-[13px]"><span class="font-medium">Remove {{ p.name }}?</span> <span class="text-muted-foreground">{{ p.allowed.length ? `${p.allowed.length} ${p.allowed.length === 1 ? 'agent loses' : 'agents lose'} it.` : 'No agent uses it.' }} Files it made stay.</span></p><Button size="sm" variant="destructive" @click="remove">Remove</Button><Button size="sm" variant="ghost" @click="removing = false">Cancel</Button></div>
            <Button v-else variant="ghost" size="sm" class="-ml-2.5 text-muted-foreground" @click="removing = true">Remove this plugin</Button>
          </section>
        </div>

        <aside class="max-@4xl:border-t" data-name="Agents">
          <div class="flex min-h-10 flex-col justify-center px-4 py-2">
            <h3 ref="who" tabindex="-1" class="font-medium text-[13px] outline-none">{{ fresh ? 'Installed. Which agents may use it?' : 'Agents that may use it' }}</h3>
            <p v-if="!p.installed" class="text-muted-foreground text-xs">Installing gives no agent access. You choose them after.</p>
            <p v-else-if="!p.allowed.length" class="text-muted-foreground text-xs" role="status" data-none>No agent can use it yet.</p>
          </div>
          <ul class="divide-y divide-border/60 border-y"><li v-for="a in team" :key="a" :class="fact"><RoleMark :agent="a" /><span class="flex-1">{{ agents[a]!.name }}</span><span class="text-muted-foreground text-xs">{{ agents[a]!.dept }}</span><Toggle v-if="p.installed" :model-value="p.allowed.includes(a)" :label="`Let the ${agents[a]!.name} use ${p.name}`" @update:model-value="v => allow(p.id, a, v)" /><span v-else class="data w-18 text-right text-muted-foreground">no access</span></li></ul>
        </aside>
      </div>
    </div>
  </main>
</template>
