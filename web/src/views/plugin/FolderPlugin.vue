<script setup lang="ts">
import type { CataloguePlugin, CatalogueAnswer, InstallPluginAnswer, PluginAsk, PluginInfo, PluginsAnswer, PluginSkillCheck } from '../../../../server/src/api-types.ts'
import { CalendarClockIcon, DatabaseIcon, GlobeIcon, GraduationCapIcon, KeyRoundIcon, PanelTopIcon, TerminalIcon, WrenchIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import PluginMark from '../../parts/PluginMark.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import { pageAt } from '../../shell/plugin-pages'
import { announce } from '../../state/announce'
import { useDocker } from '../../state/containers'
import { money } from '../../state/format'
import { changed } from '../../state/live'
import { useDiscard } from '../../state/packages'
import { pluginAt } from '../../state/plugin-at'
import { effectOf } from '../../state/plugin-tools'
import { planWord } from '../../state/schedules'
import { useSending } from '../../state/sending'
import { listed } from '../../state/skills'
import DockerNote from './DockerNote.vue'
import LastProblem from './LastProblem.vue'
import LeftToDo from './LeftToDo.vue'
import NobodyChecked from './NobodyChecked.vue'
import ReadSkills from './ReadSkills.vue'
import RemovePlugin from './RemovePlugin.vue'
import ReplaceBox from './ReplaceBox.vue'
import ToolAgents from './ToolAgents.vue'
import ToolsPart from './ToolsPart.vue'

/** The facts about a plugin that came as a folder or as a file: before its install, before an update, and after. `found` is what can be installed, `installed` what runs now. */
const props = defineProps<{ id: string, installed: PluginInfo | undefined, found: CataloguePlugin | undefined, plugins: PluginsAnswer, catalogue: CatalogueAnswer }>()
const emit = defineEmits<{ reload: [] }>()
const p = computed(() => props.installed ?? props.found!)
const update = computed(() => props.installed && props.found?.state === 'update' ? props.found : null)
/** The folder that one click would install: the plugin itself, or its update. */
const next = computed(() => props.installed ? update.value : props.found?.state === 'ready' ? props.found : null)
const damaged = computed(() => props.found?.state === 'damaged' ? props.found.problem : null)
/** The package from a file that waits. Nobody checked it, so the page says more about it. */
const waiting = computed(() => props.found?.waitingSince ? props.found : null)
const fromFile = computed(() => next.value && waiting.value ? next.value : null)
/** Corpo has a plugin with this name now, and the one that is installed came from a file. */
const otherMaker = computed(() => props.found?.state === 'installed' ? props.found.problem : null)
const status = computed(() => update.value ? { status: 'waiting', word: 'Update ready' } as const : props.installed ? { status: 'ok', word: props.installed.origin === 'file' ? 'Installed from a file' : 'Installed' } as const : damaged.value ? { status: 'off', word: 'Damaged' } as const : waiting.value ? { status: 'waiting', word: 'Not installed yet' } as const : null)
const facts = computed(() => [...p.value.version ? [['Version', p.value.version]] : [], ...p.value.publisher ? [['Says it is from', p.value.publisher]] : []])
const icons: Record<PluginAsk['kind'], object> = { data: DatabaseIcon, service: GlobeIcon, key: KeyRoundIcon, program: TerminalIcon }

/** An update can bring the first tools. */
const withTools = computed(() => !p.value.ownTools.length && update.value ? update.value : p.value)
const docker = useDocker(() => withTools.value)
/** Access stays over an update, so those who have it get a new tool with it. */
const getNewTools = computed(() => update.value?.newAsks.some(a => update.value!.ownTools.some(t => t.name === a.tool)) ? props.installed!.agents.filter(a => a.allowed).map(a => a.name) : [])

// What an install does with each skill. The owner reads it before the button.
const named = (s: PluginSkillCheck) => s.existing && s.existing.name !== s.name ? ` You call it ${s.existing.name}.` : ''
function skillWord(s: PluginSkillCheck): string {
  if (s.will === 'add') return 'New. It comes to your skills, and no agent gets it by itself.'
  if (s.will === 'same') return `You have exactly this skill already, so nothing changes.${named(s)}`
  if (s.will === 'keep') return `You changed it, and the plugin has nothing new for it. Your text stays.${named(s)}`
  if (!s.changedByYou && !s.needsYes && props.installed?.skills.some(x => x.id === s.existing!.id)) return `It has a new text. That becomes version ${s.existing!.version + 1}, and the text of now stays in the history.${named(s)}`
  return s.changedByYou ? `You changed it. Your text is replaced by version ${s.existing!.version + 1}, and it stays in the history.${named(s)}`
    : `You have a skill with this name. It gets the text of the plugin as version ${s.existing!.version + 1}, and yours stays in the history.${named(s)}`
}
const replaced = computed(() => update.value?.skills.filter(s => s.changedByYou && s.will === 'change' && !s.needsYes) ?? [])

/** The skills of his own whose text may be replaced, by name. Every one of them starts without a yes. */
const yes = ref<Record<string, boolean>>({})
const mine = computed(() => next.value?.skills.filter(s => s.needsYes) ?? [])
const unsaid = computed(() => mine.value.filter(s => !yes.value[s.name]).map(s => s.existing!.name))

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
/** What the owner does here himself needs no note that something changed. */
let isMine = false
/** What waited is gone, and not by a click on this page. */
const isGone = ref(false)
const goneWord = computed(() => !isGone.value || next.value || !props.installed ? '' : wasUpdate ? `The newer version does not wait any more. You have version ${props.installed.version || 'without a number'}.` : 'This plugin is installed now.')
let wasUpdate = false
const seen = (c: CataloguePlugin | null) => c && JSON.stringify([c.version, c.checksum, c.asks, c.skills, c.services, c.programs, c.needs.map(n => n.id)])
async function install() {
  const c = next.value
  if (!c || waits.value || unsaid.value.length)
    return
  note.value = ''
  const isUpdate = !!props.installed
  const done = await send<InstallPluginAnswer>(`/api/plugins/${c.id}/install`, { version: c.version, checksum: c.checksum, access: c.asks.map(a => a.id), skills: c.skills.map(s => ({ name: s.name, basedOn: s.existing?.version ?? null })), ...fromFile.value ? { replace: mine.value.filter(s => yes.value[s.name]).map(s => s.name) } : {} })
  if (!done) {
    const { code, message } = problem.value ?? {}
    if (code && ['changed', 'bad_input', 'not_found', 'would_replace', 'in_use'].includes(code)) {
      old.value = props.catalogue
      yes.value = {}
      note.value = code === 'would_replace' || code === 'in_use' ? `${message} Below is how it is now.` : `Nothing was ${isUpdate ? 'updated' : 'installed'}, because the plugin is not the same any more as on your page. Below is how it is now. Look at it again.`
      problem.value = null
      emit('reload')
    }
    return
  }
  isMine = true
  changed(['/api/plugins', '/api/catalogue', '/api/skills', '/api/agents'], done.asOf)
  announce(isUpdate ? `${c.name} is updated to version ${done.version}` : `${c.name} is installed`)
  // The button is gone. What comes next stands where the owner reads on.
  const title = () => box.value?.querySelector<HTMLElement>('[data-todo-title]')
  for (let i = 0; i < 80 && !(title() && !next.value); i++) await new Promise(r => setTimeout(r, 25))
  await nextTick()
  title()?.focus()
}
/** Something changed elsewhere, and the page follows it. The owner must not press the button for something that he has not seen. */
watch([() => seen(next.value), next] as const, ([now, c], [before, had]) => {
  if (now === before)
    return
  yes.value = {}
  if (now)
    isMine = isGone.value = false
  else if (had && !isMine && !busy.value) {
    wasUpdate = had.installed !== null
    isGone.value = true
  }
  if (!c || !before || busy.value)
    return
  justChanged.value = true
  clearTimeout(calm)
  calm = setTimeout(() => { justChanged.value = false }, 1500)
  note.value ||= 'This plugin changed while you looked at it. Below is how it is now.'
}, { flush: 'sync' })

// Throwing the package away asks nothing, because the file is still on the computer of the owner.
const router = useRouter()
const { busy: throwing, problem: notThrown, discard } = useDiscard()
async function throwAway() {
  const { name, checksum } = waiting.value!
  const kept = props.installed
  isMine = true
  const says = kept ? `The file for ${kept.name} was thrown away. Version ${kept.version || 'without a number'} stays installed.` : `${name} was thrown away. Nothing of it was installed, and the file is still on your computer.`
  if (await discard(props.id, checksum, () => router.push({ path: '/plugins', state: { note: says } })))
    return announce(says)
  isMine = false
  if (notThrown.value?.code !== 'changed')
    return
  old.value = props.catalogue
  yes.value = {}
  note.value = `${notThrown.value.message} Below is how it is now.`
  notThrown.value = null
  emit('reload')
}

/** He chose this file to update another plugin. */
const state = history.state as { added?: boolean, insteadOf?: string } | null
const insteadOf = computed(() => waiting.value && state?.insteadOf ? props.plugins.plugins.find(x => x.id === state.insteadOf)?.name : undefined)
onMounted(() => { if (state?.added) box.value?.querySelector<HTMLElement>('[data-nobody-checked] h3, [data-nothing-new] h3, [data-damaged] h3')?.focus() })
/** The notes of the new version. The ones of the installed version stand further down. */
const newNotes = computed(() => fromFile.value && props.installed ? [...fromFile.value.notRun, ...fromFile.value.notes].filter(t => !props.installed!.notRun.includes(t) && !props.installed!.notes.includes(t)) : [])
const fact = 'flex min-h-11 items-center gap-3 px-4 py-1.5 text-[13px]'
const sub = 'block text-muted-foreground text-xs leading-5'
</script>

<template>
  <div ref="box" class="@container flex-1 overflow-y-auto" data-plugin-page :data-plugin-state="installed ? update ? 'update' : 'installed' : found!.state">
    <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3" data-name="About">
      <PluginMark :id="p.id" class="size-10" />
      <div class="min-w-56 flex-1 [overflow-wrap:anywhere]"><h2 class="flex flex-wrap items-center gap-x-3 font-semibold text-lg leading-6 tracking-tight">{{ p.name }}<StatusLabel v-if="status" v-bind="status" class="font-normal tracking-normal" /></h2><p v-if="p.about" class="max-w-2xl text-[13px] text-muted-foreground leading-5">{{ p.about }}</p></div>
      <dl v-if="facts.length" class="flex divide-x" aria-label="Facts"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data max-w-64 font-medium text-[13px]! [overflow-wrap:anywhere]">{{ v }}</dd></div></dl>
      <Button v-if="next && !installed && !fromFile" class="max-sm:w-full" :disabled="busy || waits" data-install @click="install">Install</Button>
      <div v-if="installed" class="flex items-center gap-1.5 max-sm:w-full"><Button v-if="installed.page" size="sm" class="max-w-80 max-sm:max-w-none max-sm:flex-1" as-child><RouterLink :to="pageAt(installed.id)" data-open-page><span class="truncate">Open {{ installed.page.title }}</span></RouterLink></Button><RemovePlugin :plugin="installed" :can-update="installed.origin === 'file' && !otherMaker" /></div>
      <p v-if="note && !installed && !fromFile" role="alert" class="w-full text-[13px]" data-changed>{{ note }}</p>
      <Failed v-if="!installed && !fromFile" :problem="problem" :busy="busy" what="Not installed." class="w-full" @again="install" />
    </header>
    <p v-if="goneWord" role="status" class="border-b bg-inset px-4 py-2 text-[13px] [overflow-wrap:anywhere]" data-gone>{{ goneWord }}</p>
    <p v-if="insteadOf" class="border-b bg-inset px-4 py-2 text-[13px] [overflow-wrap:anywhere]" data-other-plugin><span class="font-medium">This is another plugin than {{ insteadOf }}.</span> It does not update {{ insteadOf }}, and that one stays as it is.</p>
    <section v-if="otherMaker" class="border-b bg-ask/[0.06] px-4 py-3" data-other-maker><h3 class="font-semibold text-sm">Corpo has a plugin with this name too</h3><p class="mt-0.5 max-w-2xl text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{{ otherMaker }}</p></section>
    <section v-if="waiting && waiting.state === 'installed'" class="border-b px-4 py-3 text-[13px]" data-nothing-new><h3 tabindex="-1" class="font-semibold text-sm outline-none">You have exactly this version already</h3><p class="mt-0.5 max-w-2xl text-muted-foreground [overflow-wrap:anywhere]">Nothing in <span class="data">{{ waiting.fileName }}</span> differs from what is installed.</p><Button size="sm" variant="outline" class="mt-3" :disabled="throwing" data-throw-away @click="throwAway">Throw away</Button><Failed :problem="notThrown" :busy="throwing" what="Not thrown away." class="mt-2" @again="throwAway" /></section>
    <section v-if="damaged" class="border-b bg-ask/[0.06] px-4 py-3" data-damaged><h3 tabindex="-1" class="font-semibold text-sm outline-none">{{ installed ? waiting ? 'The new file for this plugin is damaged' : 'The folder of this plugin is damaged' : 'This plugin is damaged and cannot be installed' }}</h3><p class="mt-0.5 max-w-2xl text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{{ damaged }}{{ installed ? waiting ? ' What you installed goes on working.' : ' What you installed goes on working. An update is not possible until the folder is right again.' : '' }}</p><Button v-if="waiting" size="sm" variant="outline" class="mt-3" :disabled="throwing" data-throw-away @click="throwAway">Throw away</Button><Failed v-if="waiting" :problem="notThrown" :busy="throwing" what="Not thrown away." class="mt-2" @again="throwAway" /></section>
    <NobodyChecked v-if="fromFile" :plugin="fromFile" />

    <section v-if="fromFile && !installed" class="space-y-2 border-b px-4 py-3 text-[13px]" data-name="Install">
      <ReplaceBox v-for="s in mine" :key="s.name" :model-value="yes[s.name] === true" @update:model-value="v => { yes[s.name] = v }" :skill="s" />
      <p v-if="note" role="alert" class="max-w-3xl [overflow-wrap:anywhere]" data-changed>{{ note }}</p>
      <Failed :problem="problem" :busy="busy || waits || unsaid.length > 0" what="Not installed." class="max-w-3xl" @again="install" />
      <Failed :problem="notThrown" :busy="throwing" what="Not thrown away." class="max-w-3xl" @again="throwAway" />
      <div class="flex flex-wrap items-center gap-2"><Button class="max-sm:flex-1" :disabled="busy || throwing || waits || unsaid.length > 0" :aria-describedby="unsaid.length ? 'install-waits' : undefined" data-install @click="install">Install</Button><Button variant="outline" :disabled="busy || throwing || waits" data-throw-away @click="throwAway">Throw away</Button><p v-if="unsaid.length" id="install-waits" class="min-w-56 flex-1 text-muted-foreground text-xs [overflow-wrap:anywhere]" data-install-waits>Install waits until you allow it to replace your text of {{ listed(unsaid) }}.</p></div>
    </section>

    <section v-if="update" class="border-b px-4 py-3 text-[13px]" data-name="Update">
      <h3 class="font-semibold text-sm [overflow-wrap:anywhere]">Version {{ update.version || 'without a number' }} is ready</h3>
      <p v-if="fromFile" class="mt-0.5 max-w-3xl [overflow-wrap:anywhere]" data-versions>You have version {{ installed!.version || 'without a number' }} now. <span v-if="update.isOlder" class="font-medium" data-older>This is older than what you have.</span><template v-else-if="update.version === installed!.version">The number is the same, but something in it differs.</template></p>
      <div v-if="update.newAsks.length" class="mt-2 max-w-2xl rounded-md border border-ask/40 bg-ask/[0.06] px-3 py-2" data-new-access><p class="font-medium">It asks for more than before:</p><ul class="mt-1 list-disc pl-5"><li v-for="a in update.newAsks" :key="a.id" class="[overflow-wrap:anywhere]">{{ a.text }}</li></ul><p v-if="getNewTools.length" class="mt-1" data-new-tools-for>{{ listed(getNewTools) }} may use this plugin already, so {{ getNewTools.length === 1 ? 'this agent gets' : 'these agents get' }} the new tools with the update.</p></div>
      <p v-else class="mt-0.5 text-muted-foreground" data-new-access="none">It asks for nothing new.</p>
      <p v-for="s in replaced" :key="s.name" class="mt-2 max-w-2xl rounded-md border border-ask/40 bg-ask/[0.06] px-3 py-2 [overflow-wrap:anywhere]" data-replaces><span class="font-medium">You changed the skill {{ s.existing!.name }}.</span> The update replaces your text. Your version {{ s.existing!.version }} stays in the history of the skill, and you can bring it back from there.</p>
      <div v-if="newNotes.length" class="mt-2 max-w-3xl" data-new-notes><p class="font-medium">About the new version:</p><ul class="mt-0.5 list-disc pl-5 text-muted-foreground"><li v-for="t in newNotes" :key="t" class="[overflow-wrap:anywhere]">{{ t }}</li></ul></div>
      <ReplaceBox v-for="s in mine" :key="s.name" :model-value="yes[s.name] === true" @update:model-value="v => { yes[s.name] = v }" class="mt-2" :skill="s" />
      <ul v-if="!fromFile && update.skills.some(s => !replaced.includes(s))" class="mt-2 text-muted-foreground" data-update-skills><li v-for="s in update.skills.filter(x => !replaced.includes(x))" :key="s.name" class="[overflow-wrap:anywhere]">The skill {{ s.name }}: {{ skillWord(s) }}</li></ul>
      <p v-if="note" role="alert" class="mt-2" data-changed>{{ note }}</p>
      <Failed :problem="problem" :busy="busy || unsaid.length > 0" what="Not updated." class="mt-2" @again="install" />
      <Failed :problem="notThrown" :busy="throwing" what="Not thrown away." class="mt-2" @again="throwAway" />
      <div class="mt-3 flex flex-wrap items-center gap-2"><Button size="sm" class="max-sm:flex-1" :disabled="busy || throwing || waits || unsaid.length > 0" :aria-describedby="unsaid.length ? 'install-waits' : undefined" data-update @click="install">{{ update.newAsks.length ? 'Allow this and update' : 'Update' }}</Button><Button v-if="fromFile" size="sm" variant="outline" :disabled="busy || throwing || waits" data-throw-away @click="throwAway">Throw away</Button><p v-if="unsaid.length" id="install-waits" class="min-w-56 flex-1 text-muted-foreground text-xs [overflow-wrap:anywhere]" data-install-waits>The update waits until you allow it to replace your text of {{ listed(unsaid) }}.</p></div>
    </section>
    <DockerNote v-if="withTools.ownTools.length" :plugin="withTools" :docker="docker" :installed="!!installed?.ownTools.length" />
    <LastProblem v-if="installed?.run?.lastProblem" :problem="installed.run.lastProblem" />
    <ReadSkills v-if="fromFile?.skills.length" :plugin="fromFile" :word="skillWord" @reload="emit('reload')" />

    <div v-if="installed || !damaged" class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
      <div class="@4xl:border-r @max-4xl:order-last @max-4xl:border-t">
        <section data-name="Access">
          <Head as="h3" :title="installed ? 'What you allowed' : 'What you allow with the install'" :count="p.asks.length" :note="p.asks.length ? 'Nothing else' : undefined" />
          <ul v-if="p.asks.length" class="divide-y divide-border/60 border-t"><li v-for="a in p.asks" :key="a.id" :class="fact"><component :is="a.tool ? WrenchIcon : icons[a.kind]" class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]">{{ a.text }}<span v-if="effectOf(p, a)" :class="sub" data-effect>{{ effectOf(p, a) }}</span></span></li></ul>
          <p v-else class="border-t px-4 py-2.5 text-[13px] text-muted-foreground">It asks for nothing. Its page sees none of your data.</p>
        </section>
        <ToolsPart v-if="installed?.ownTools.length" :plugin="installed" :docker="docker.state.value" />
        <section v-if="!fromFile || installed || p.page || p.schedule || p.ownTools.length" class="border-t" data-name="Brings">
          <Head as="h3" title="What it brings" />
          <ul class="divide-y divide-border/60 border-t">
            <li v-if="p.page" :class="fact"><PanelTopIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">A page: {{ p.page.title }}</span><span :class="sub">It stands in the menu, below Plugins. It is locked in, and sees only what you allow.</span></span></li>
            <li v-if="p.ownTools.length" :class="fact" data-brings-tools><WrenchIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">{{ p.ownTools.length === 1 ? 'A tool' : `${p.ownTools.length} tools` }} for agents: {{ listed(p.ownTools.map(t => t.name)) }}</span><span :class="sub">Only agents that you choose can use {{ p.ownTools.length === 1 ? 'it' : 'them' }}. Docker is needed for that.</span></span></li>
            <template v-if="installed"><li v-for="s in installed.skills" :key="s.id" :class="fact"><GraduationCapIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">The skill <RouterLink :to="`/company/skills/${s.id}`" class="open tap inline-flex items-center">{{ s.name }}</RouterLink></span><span :class="sub">Version {{ s.version }}{{ s.changedByYou ? ', changed by you' : '' }}</span></span></li></template>
            <template v-else-if="!fromFile"><li v-for="s in found!.skills" :key="s.name" :class="fact" :data-skill="s.will"><GraduationCapIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">The skill <RouterLink v-if="s.existing" :to="`/company/skills/${s.existing.id}`" class="open tap inline-flex items-center">{{ s.name }}</RouterLink><template v-else>{{ s.name }}</template></span><span :class="sub">{{ s.description }}</span><span :class="[sub, 'text-foreground']">{{ skillWord(s) }}</span></span></li></template>
            <li v-if="p.schedule" :class="fact"><CalendarClockIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">A suggested schedule, off until you switch it on</span><span :class="sub">{{ planWord(p.schedule) }}, at most {{ p.schedule.limits.ms / 60_000 }} minutes and {{ money(p.schedule.limits.micros) }} for each run</span></span></li>
          </ul>
        </section>
        <section v-if="p.needs.length" class="border-t" data-name="Needs">
          <Head as="h3" title="What it needs" :count="p.needs.length" />
          <ul class="divide-y divide-border/60 border-t"><li v-for="n in p.needs" :key="n.id" :class="fact"><PluginMark :id="n.id" /><span class="flex-1 [overflow-wrap:anywhere]"><RouterLink :to="pluginAt(n.id)" class="open tap inline-flex items-center font-medium">{{ n.name }}</RouterLink><span :class="sub">{{ n.reason }}</span></span><StatusLabel :status="n.isThere ? 'ok' : 'off'" :word="n.isThere ? 'Installed' : 'Missing'" /></li></ul>
        </section>
        <section class="border-t px-4 py-3 text-[13px]" data-name="Not run"><h3 class="font-medium">What Corpo does not run</h3><p class="mt-0.5 max-w-2xl text-muted-foreground leading-5">Corpo runs only the tools that a plugin names before the install, locked in a container. It never runs other programs, servers and hooks. {{ p.notRun.length ? 'About this one:' : 'This one has none.' }}</p><ul v-if="p.notRun.length" class="mt-1 max-w-2xl list-disc pl-5"><li v-for="t in p.notRun" :key="t" class="[overflow-wrap:anywhere]">{{ t }}</li></ul></section>
        <section v-if="p.notes.length" class="border-t px-4 py-3 text-[13px]" data-name="Left out"><h3 class="font-medium">What was left out</h3><ul class="mt-0.5 max-w-2xl list-disc pl-5 text-muted-foreground"><li v-for="t in p.notes" :key="t" class="[overflow-wrap:anywhere]">{{ t }}</li></ul></section>
      </div>
      <aside><template v-if="installed"><LeftToDo :plugin="installed" :plugins="plugins" /><ToolAgents v-if="installed.ownTools.length" :plugin="installed" /></template><section v-else class="px-4 py-3 text-[13px]" data-name="After the install"><template v-if="!fromFile"><h3 class="font-medium">Before you install it</h3><p class="mt-0.5 mb-3 text-muted-foreground leading-5 [overflow-wrap:anywhere]">{{ p.publisher ? `The plugin says it is from ${p.publisher}. Nobody checked that.` : 'The plugin does not say who made it.' }}</p></template><h3 class="font-medium">After the install</h3><p class="mt-0.5 text-muted-foreground leading-5">Nothing starts by itself, and no agent gets anything. You choose the agent and switch on the schedule.</p></section></aside>
    </div>
  </div>
</template>
