<script setup lang="ts">
import type { CataloguePlugin, CatalogueAnswer, InstallPluginAnswer, PluginAsk, PluginInfo, PluginsAnswer, PluginSkillCheck } from '../../../../server/src/api-types.ts'
import { CalendarClockIcon, DatabaseIcon, GlobeIcon, GraduationCapIcon, KeyRoundIcon, PanelTopIcon, TerminalIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import PluginMark from '../../parts/PluginMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import { pageAt } from '../../shell/plugin-pages'
import { announce } from '../../state/announce'
import { money } from '../../state/format'
import { changed } from '../../state/live'
import { planWord } from '../../state/schedules'
import { useSending } from '../../state/sending'
import LeftToDo from './LeftToDo.vue'
import RemovePlugin from './RemovePlugin.vue'

/** The facts about a plugin that is a folder: before its install, before an update, and after. `found` is the folder, `installed` what runs now. */
const props = defineProps<{ id: string, installed: PluginInfo | undefined, found: CataloguePlugin | undefined, plugins: PluginsAnswer, catalogue: CatalogueAnswer }>()
const emit = defineEmits<{ reload: [] }>()
const p = computed(() => props.installed ?? props.found!)
const update = computed(() => props.installed && props.found?.state === 'update' ? props.found : null)
/** The folder that one click would install: the plugin itself, or its update. */
const next = computed(() => props.installed ? update.value : props.found?.state === 'ready' ? props.found : null)
const damaged = computed(() => props.found?.state === 'damaged' ? props.found.problem : null)
const status = computed(() => update.value ? { status: 'waiting', word: 'Update ready' } as const : props.installed ? { status: 'ok', word: 'Installed' } as const : damaged.value ? { status: 'off', word: 'Damaged' } as const : null)
const facts = computed(() => [...p.value.version ? [['Version', p.value.version]] : [], ...p.value.publisher ? [['Says it is from', p.value.publisher]] : []])
const icons: Record<PluginAsk['kind'], object> = { data: DatabaseIcon, service: GlobeIcon, key: KeyRoundIcon, program: TerminalIcon }

// What an install does with each skill. The owner reads it before the button.
const named = (s: PluginSkillCheck) => s.existing && s.existing.name !== s.name ? ` You call it ${s.existing.name}.` : ''
function skillWord(s: PluginSkillCheck): string {
  if (s.will === 'add') return 'New. It comes to your skills, and no agent gets it by itself.'
  if (s.will === 'same') return `You have exactly this skill already, so nothing changes.${named(s)}`
  if (s.will === 'keep') return `You changed it, and the plugin has nothing new for it. Your text stays.${named(s)}`
  return s.changedByYou ? `You changed it. Your text is replaced by version ${s.existing!.version + 1}, and it stays in the history.${named(s)}`
    : `You have a skill with this name. It gets the text of the plugin as version ${s.existing!.version + 1}, and yours stays in the history.${named(s)}`
}
const replaced = computed(() => update.value?.skills.filter(s => s.changedByYou && s.will === 'change') ?? [])

// The install. What goes to the server is exactly what stands on this page.
const { busy, problem, send } = useSending(() => `install:${props.id}`)
const box = ref<HTMLElement | null>(null)
/** The answer that the server called old. The button waits for a newer one. */
const old = shallowRef<CatalogueAnswer | null>(null)
/** New facts came by themselves. A click that was on its way for the old ones must not count for them. */
const justChanged = ref(false)
let calm: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(calm))
const waits = computed(() => old.value === props.catalogue || justChanged.value)
const note = ref('')
const seen = (c: CataloguePlugin | null) => c && JSON.stringify([c.version, c.checksum, c.asks, c.skills, c.services, c.programs, c.needs.map(n => n.id)])
async function install() {
  const c = next.value
  if (!c || waits.value)
    return
  note.value = ''
  const isUpdate = !!props.installed
  const done = await send<InstallPluginAnswer>(`/api/plugins/${c.id}/install`, { version: c.version, checksum: c.checksum, access: c.asks.map(a => a.id), skills: c.skills.map(s => ({ name: s.name, basedOn: s.existing?.version ?? null })) })
  if (!done) {
    if (problem.value?.code === 'changed' || problem.value?.code === 'bad_input' || problem.value?.code === 'not_found') {
      old.value = props.catalogue
      note.value = `Nothing was ${isUpdate ? 'updated' : 'installed'}, because the plugin is not the same any more as on your page. Below is how it is now. Look at it again.`
      problem.value = null
      emit('reload')
    }
    return
  }
  changed(['/api/plugins', '/api/catalogue', '/api/skills', '/api/agents'], done.asOf)
  announce(isUpdate ? `${c.name} is updated to version ${done.version}` : `${c.name} is installed`)
  // The button is gone. What comes next stands where the owner reads on.
  const title = () => box.value?.querySelector<HTMLElement>('[data-todo-title]')
  for (let i = 0; i < 80 && !(title() && !next.value); i++) await new Promise(r => setTimeout(r, 25))
  await nextTick()
  title()?.focus()
}
/** Something changed elsewhere, and the page follows it. The owner must not press the button for something that he has not seen. */
watch(() => seen(next.value), (now, before) => {
  if (!now || !before || busy.value)
    return
  justChanged.value = true
  clearTimeout(calm)
  calm = setTimeout(() => { justChanged.value = false }, 1500)
  note.value ||= 'This plugin changed while you looked at it. Below is how it is now.'
}, { flush: 'sync' })
const fact = 'flex min-h-11 items-center gap-3 px-4 py-1.5 text-[13px]'
const sub = 'block text-muted-foreground text-xs leading-5'
</script>

<template>
  <div ref="box" class="@container flex-1 overflow-y-auto" data-plugin-page :data-plugin-state="installed ? update ? 'update' : 'installed' : found!.state">
    <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3" data-name="About">
      <PluginMark :id="p.id" class="size-10" />
      <div class="min-w-56 flex-1 [overflow-wrap:anywhere]"><h2 class="flex flex-wrap items-center gap-x-3 font-semibold text-lg leading-6 tracking-tight">{{ p.name }}<StatusLabel v-if="status" v-bind="status" class="font-normal tracking-normal" /></h2><p v-if="p.about" class="max-w-2xl text-[13px] text-muted-foreground leading-5">{{ p.about }}</p></div>
      <dl v-if="facts.length" class="flex divide-x" aria-label="Facts"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data max-w-64 font-medium text-[13px]! [overflow-wrap:anywhere]">{{ v }}</dd></div></dl>
      <Button v-if="next && !installed" class="max-sm:w-full" :disabled="busy || waits" data-install @click="install">Install</Button>
      <div v-if="installed" class="flex items-center gap-1.5 max-sm:w-full"><Button v-if="installed.page" size="sm" class="max-w-80 max-sm:max-w-none max-sm:flex-1" as-child><RouterLink :to="pageAt(installed.id)" data-open-page><span class="truncate">Open {{ installed.page.title }}</span></RouterLink></Button><RemovePlugin :plugin="installed" /></div>
      <p v-if="note && !installed" role="alert" class="w-full text-[13px]" data-changed>{{ note }}</p>
      <Failed v-if="!installed" :problem="problem" :busy="busy" what="Not installed." class="w-full" @again="install" />
    </header>
    <section v-if="damaged" class="border-b bg-ask/[0.06] px-4 py-3" data-damaged><h3 class="font-semibold text-sm">{{ installed ? 'The folder of this plugin is damaged' : 'This plugin is damaged and cannot be installed' }}</h3><p class="mt-0.5 max-w-2xl text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{{ damaged }}{{ installed ? ' What you installed goes on working. An update is not possible until the folder is right again.' : '' }}</p></section>

    <section v-if="update" class="border-b px-4 py-3 text-[13px]" data-name="Update">
      <h3 class="font-semibold text-sm">Version {{ update.version || 'without a number' }} is ready</h3>
      <div v-if="update.newAsks.length" class="mt-2 max-w-2xl rounded-md border border-ask/40 bg-ask/[0.06] px-3 py-2" data-new-access><p class="font-medium">It asks for more than before:</p><ul class="mt-1 list-disc pl-5"><li v-for="a in update.newAsks" :key="a.id" class="[overflow-wrap:anywhere]">{{ a.text }}</li></ul></div>
      <p v-else class="mt-0.5 text-muted-foreground" data-new-access="none">It asks for nothing new.</p>
      <p v-for="s in replaced" :key="s.name" class="mt-2 max-w-2xl rounded-md border border-ask/40 bg-ask/[0.06] px-3 py-2 [overflow-wrap:anywhere]" data-replaces><span class="font-medium">You changed the skill {{ s.existing!.name }}.</span> The update replaces your text. Your version {{ s.existing!.version }} stays in the history of the skill, and you can bring it back from there.</p>
      <ul v-if="update.skills.some(s => !replaced.includes(s))" class="mt-2 text-muted-foreground" data-update-skills><li v-for="s in update.skills.filter(x => !replaced.includes(x))" :key="s.name" class="[overflow-wrap:anywhere]">The skill {{ s.name }}: {{ skillWord(s) }}</li></ul>
      <p v-if="note" role="alert" class="mt-2" data-changed>{{ note }}</p>
      <Failed :problem="problem" :busy="busy" what="Not updated." class="mt-2" @again="install" />
      <Button size="sm" class="mt-3 max-sm:w-full" :disabled="busy || waits" data-update @click="install">{{ update.newAsks.length ? 'Allow this and update' : 'Update' }}</Button>
    </section>

    <div v-if="installed || !damaged" class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
      <div class="@4xl:border-r @max-4xl:order-last @max-4xl:border-t">
        <section data-name="Access">
          <Head as="h3" :title="installed ? 'What you allowed' : 'What you allow with the install'" :count="p.asks.length" :note="p.asks.length ? 'Nothing else' : undefined" />
          <ul v-if="p.asks.length" class="divide-y divide-border/60 border-t"><li v-for="a in p.asks" :key="a.id" :class="fact"><component :is="icons[a.kind]" class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]">{{ a.text }}<span v-if="a.kind !== 'data'" :class="sub">Corpo cannot do this yet, so it has no effect today.</span></span></li></ul>
          <p v-else class="border-t px-4 py-2.5 text-[13px] text-muted-foreground">It asks for nothing. Its page sees none of your data.</p>
        </section>
        <section class="border-t" data-name="Brings">
          <Head as="h3" title="What it brings" />
          <ul class="divide-y divide-border/60 border-t">
            <li v-if="p.page" :class="fact"><PanelTopIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">A page: {{ p.page.title }}</span><span :class="sub">It stands in the menu, below Plugins. It is locked in, and sees only what you allow.</span></span></li>
            <template v-if="installed"><li v-for="s in installed.skills" :key="s.id" :class="fact"><GraduationCapIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">The skill <RouterLink :to="`/company/skills/${s.id}`" class="open tap inline-flex items-center">{{ s.name }}</RouterLink></span><span :class="sub">Version {{ s.version }}{{ s.changedByYou ? ', changed by you' : '' }}</span></span></li></template>
            <template v-else><li v-for="s in found!.skills" :key="s.name" :class="fact" :data-skill="s.will"><GraduationCapIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">The skill <RouterLink v-if="s.existing" :to="`/company/skills/${s.existing.id}`" class="open tap inline-flex items-center">{{ s.name }}</RouterLink><template v-else>{{ s.name }}</template></span><span :class="sub">{{ s.description }}</span><span :class="[sub, 'text-foreground']">{{ skillWord(s) }}</span></span></li></template>
            <li v-if="p.schedule" :class="fact"><CalendarClockIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">A suggested schedule, off until you switch it on</span><span :class="sub">{{ planWord(p.schedule) }}, at most {{ p.schedule.limits.ms / 60_000 }} minutes and {{ money(p.schedule.limits.micros) }} for each run</span></span></li>
          </ul>
        </section>
        <section v-if="p.needs.length" class="border-t" data-name="Needs">
          <Head as="h3" title="What it needs" :count="p.needs.length" />
          <ul class="divide-y divide-border/60 border-t"><li v-for="n in p.needs" :key="n.id" :class="fact"><PluginMark :id="n.id" /><span class="flex-1 [overflow-wrap:anywhere]"><RouterLink :to="`/plugins/${n.id}`" class="open tap inline-flex items-center font-medium">{{ n.name }}</RouterLink><span :class="sub">{{ n.reason }}</span></span><StatusLabel :status="n.isThere ? 'ok' : 'off'" :word="n.isThere ? 'Installed' : 'Missing'" /></li></ul>
        </section>
        <section class="border-t px-4 py-3 text-[13px]" data-name="Not run"><h3 class="font-medium">What Corpo does not run</h3><p class="mt-0.5 max-w-2xl text-muted-foreground leading-5">A plugin can hold programs, servers and hooks. Corpo never runs them. {{ p.notRun.length ? 'This one has some:' : 'This one has none.' }}</p><ul v-if="p.notRun.length" class="mt-1 max-w-2xl list-disc pl-5"><li v-for="t in p.notRun" :key="t" class="[overflow-wrap:anywhere]">{{ t }}</li></ul></section>
        <section v-if="p.notes.length" class="border-t px-4 py-3 text-[13px]" data-name="Left out"><h3 class="font-medium">What was left out</h3><ul class="mt-0.5 max-w-2xl list-disc pl-5 text-muted-foreground"><li v-for="t in p.notes" :key="t" class="[overflow-wrap:anywhere]">{{ t }}</li></ul></section>
      </div>
      <aside><LeftToDo v-if="installed" :plugin="installed" :plugins="plugins" /><section v-else class="px-4 py-3 text-[13px]" data-name="After the install"><h3 class="font-medium">Before you install it</h3><p class="mt-0.5 text-muted-foreground leading-5 [overflow-wrap:anywhere]">{{ p.publisher ? `The plugin says it is from ${p.publisher}. Nobody checked that.` : 'The plugin does not say who made it.' }}</p><h3 class="mt-3 font-medium">After the install</h3><p class="mt-0.5 text-muted-foreground leading-5">Nothing starts by itself, and no agent gets anything. You choose the agent and switch on the schedule.</p></section></aside>
    </div>
  </div>
</template>
