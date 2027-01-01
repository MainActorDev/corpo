<script setup lang="ts">
import type { PluginPageAnswer, PluginPermission, ThreadAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { until } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Ask from '../../parts/Ask.vue'
import Loading from '../../parts/Loading.vue'
import { announce } from '../../state/announce'
import { get, problemOf } from '../../state/api'
import { useFocusGuard } from '../../state/focus-guard'
import { connection, useSignal } from '../../state/live'
import { askForPlugin, isChange, notSaved, type PluginChange } from '../../state/plugin-changes'
import { addressesIn, floodGate, placeOf, readMessage, TOOLS, webAddress, type Message } from '../../state/plugin-messages'
import { forgetNotes, hasStopped, note, unnote } from '../../state/plugin-note'
import { dark } from '../../state/theme'

/**
 * The page of a plugin, from the second address. Anybody can have written it, so it is locked in: it can draw itself, and ask
 * for what the owner allowed over a private line. What it does wrong ends it, and the rest of Corpo goes on.
 */
const props = defineProps<{ id: string, version: string, title: string, data: PluginPermission[] }>()
const emit = defineEmits<{ leave: [] }>()
const router = useRouter()

const PATIENCE_MS = 20_000
/** Chrome puts the next page into the process of the one that hung, and ends that process only a moment later. */
const AFTER_HANG_MS = 5000
const TRIES_AFTER_HANG = 4
/** After its first script or after it was loaded, a page that does not say that it is ready is shown anyway. */
const DRAWN_MS = 1500
const PING_MS = 4000
const ANSWER_MS = 15_000
const MAX_ADDRESS = 2000
const OFF = 'The second address of Corpo does not answer, so the page cannot be shown.'
const SECOND = 'This page tried to put another page in its place, so Corpo closed it.'
const FLOOD = 'This page sent too many messages at once, so Corpo closed it.'
const THIEF = 'This page took the keyboard away from Corpo again and again, so Corpo closed it.'
const SILENT = 'This page stopped answering, so Corpo closed it.'

const box = ref<HTMLElement | null>(null)
const frame = ref<HTMLIFrameElement | null>(null)
const state = ref<'loading' | 'shown' | 'asking' | 'ended'>('loading')
const why = ref('')
/** A new link makes a new frame, because the line belongs to the first document of a frame only. */
const link = ref<{ url: string, nr: number } | null>(null)
let nr = 0
let line: MessagePort | null = null
let loads = 0
let renewed = false
let isFlood = floodGate()
/** It did something wrong, so only the owner opens it again. */
let caught = false
/** So often a page that hung may be tried again without a word to the owner. */
let triesLeft = 0
/** When the page was asked whether it still works. 0 while nothing waits. */
let pingedAt = 0
let pings = 0
/** The addresses that Corpo itself gave to this page. */
const known = new Set<string>()
/** The newest change that did not go through. The page says so, but not any more once it is gone. */
let failed: PluginChange | null = null
const timers = new Map<string, ReturnType<typeof setTimeout>>()
function later(name: string, ms: number, then: () => void): void {
  clearTimeout(timers.get(name))
  timers.set(name, setTimeout(then, ms))
}

/** Takes the frame away. A page that hangs in its own process leaves the note, also when the owner only goes to another page. */
function end(hangs = pingedAt > 0 && performance.now() - pingedAt > 3000): void {
  nr++
  for (const t of timers.values()) clearTimeout(t)
  timers.clear()
  line?.close()
  line = null
  // Without a frame there is nothing to forget: a page that was closed because it hung keeps its note.
  if (!hangs && link.value)
    unnote(props.id)
  link.value = null
  asked.value = null
  loads = pingedAt = 0
  known.clear()
  if (failed) notSaved(failed)
  failed = null
}
function stop(reason: string, hangs = false): void {
  const hadFocus = document.activeElement === frame.value
  end(hangs)
  why.value = reason
  state.value = 'ended'
  if (hadFocus) void nextTick(() => box.value?.querySelector<HTMLElement>('[data-again]')?.focus())
}

function punish(reason: string, hangs = false): void {
  caught = true
  stop(reason, hangs)
}

async function load(again = false): Promise<void> {
  end()
  const mine = nr
  renewed = again
  caught = false
  isFlood = floodGate()
  guard.restart()
  state.value = 'loading'
  try {
    const { url, version } = await get<PluginPageAnswer>(`/api/plugins/${encodeURIComponent(props.id)}/page`)
    // After an update the list of plugins comes on its own, and it says what this version may ask for.
    if (version !== props.version)
      await until(() => props.version).toBe(version, { timeout: 3000 })
    if (mine !== nr)
      return
    note(props.id)
    link.value = { url, nr: mine }
    later('patience', triesLeft ? AFTER_HANG_MS : PATIENCE_MS, () => {
      if (!triesLeft)
        return stop(OFF)
      triesLeft--
      void load()
    })
  }
  catch (e) {
    if (mine === nr)
      stop(problemOf(e).message)
  }
}
/** Something around the page changed. What was closed for a reason stays closed. */
async function loadAnew(says: string): Promise<void> {
  if (caught || state.value === 'asking')
    return
  await load()
  if (link.value)
    announce(says)
}
function openAnyway(): void {
  triesLeft = hasStopped(props.id) ? TRIES_AFTER_HANG : 0
  forgetNotes(props.id)
  void load()
}
function show(): void {
  if (state.value !== 'loading' || !line)
    return
  state.value = 'shown'
}

/** The first script of the page says that it came. It gets one end of a line, and after that nothing outside of the line counts. */
function onWindow(e: MessageEvent): void {
  if (!frame.value || e.source !== frame.value.contentWindow)
    return
  if (isFlood())
    return punish(FLOOD)
  if ((e.data as { corpo?: unknown } | null)?.corpo !== 'shown')
    return
  if (line)
    return punish(SECOND)
  triesLeft = 0
  const { port1, port2 } = new MessageChannel()
  line = port1
  line.onmessage = onLine
  // A page in a sandbox has no address of its own that could stand here.
  frame.value.contentWindow!.postMessage({ corpo: 'port' }, '*', [port2])
  clearTimeout(timers.get('patience'))
  later('drawn', DRAWN_MS, show)
  ping()
}
/** A browser says "loaded" for a refusal too, and then the first script never spoke. The word of it can come a moment later. */
async function onLoad(): Promise<void> {
  const mine = nr
  if (++loads > 1)
    return punish(SECOND)
  for (let i = 0; i < 20 && !line; i++) {
    await new Promise(done => setTimeout(done, 50))
    if (mine !== nr)
      return
  }
  if (line)
    return
  // The link was too old, or from before a restart of the server. A new one is tried once.
  if (renewed)
    stop(OFF)
  else void load(true)
}

const tell = (method: string, params: object = {}): void => line?.postMessage({ jsonrpc: '2.0', method, params })
function ping(): void {
  pingedAt = performance.now()
  note(props.id)
  line!.postMessage({ jsonrpc: '2.0', id: `ping-${++pings}`, method: 'ping' })
  // After a sleep of the computer this comes at once, before the answer. So the page gets a moment more.
  later('ping', ANSWER_MS, () => later('ping', 3000, () => document.hidden ? ping() : punish(SILENT, true)))
}
function pong(): void {
  pingedAt = 0
  unnote(props.id)
  later('ping', PING_MS, ping)
}

function onLine(e: MessageEvent): void {
  if (isFlood())
    return punish(FLOOD)
  const m = readMessage(e.data)
  const to = line!
  const answer = (body: { result: object } | { error: { code: number, message: string, data?: object } }) => to.postMessage({ jsonrpc: '2.0', id: m.id, ...body })
  const refuse = (message: string, code = -32000, data?: object) => answer({ error: { code, message, ...data ? { data } : {} } })
  if ('error' in m)
    return m.id === undefined ? undefined : refuse(m.error.message, m.error.code)
  if (m.method === undefined) {
    if (m.id === `ping-${pings}` && pingedAt)
      pong()
    return
  }
  if (m.id === undefined) {
    if (m.method === 'ui/notifications/initialized')
      show()
    else if (m.method === 'corpo/escape' && document.activeElement === frame.value) {
      guard.leave()
      emit('leave')
    }
    return
  }
  if (m.method === 'ui/initialize') {
    return answer({ result: {
      protocolVersion: '2026-01-26', hostInfo: { name: 'Corpo', version: '1' }, hostCapabilities: { openLinks: {}, serverTools: {} },
      hostContext: { theme: dark.value ? 'dark' : 'light', locale: 'en-GB', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      corpo: { tools: props.data.flatMap(p => TOOLS[p]) },
    } })
  }
  if (m.method === 'tools/call')
    return void callTool(m, to, result => answer({ result }), refuse)
  if (m.method === 'ui/open-link')
    return void openLink(m, () => answer({ result: {} }), refuse)
  refuse('Method not found', -32601)
}

type Refuse = (message: string, code?: number, data?: object) => void
async function callTool({ params }: Message, to: MessagePort, answer: (result: object) => void, refuse: Refuse): Promise<void> {
  const { name, arguments: args = {} } = params
  if (typeof name !== 'string' || args === null || typeof args !== 'object' || Array.isArray(args))
    return refuse('A call needs a name and arguments.', -32602)
  const call = { tool: name, args: args as Record<string, unknown> }
  const change = isChange(call.args) ? { plugin: props.id, page: props.title, call } : null
  try {
    const { result } = await askForPlugin(props.id, call)
    if (change)
      failed = null
    if (to !== line)
      return
    for (const a of addressesIn(result)) known.add(a)
    answer({ content: [], structuredContent: result })
  }
  catch (e) {
    const p = problemOf(e)
    // Nobody is there any more who could say that it was not saved.
    if (change && (to !== line || p.code === 'not_signed_in'))
      return notSaved(change)
    if (change)
      failed = p.code === 'unreachable' || p.code === 'internal' ? change : null
    refuse(p.message, -32000, { code: p.code })
  }
}

/** An address that the page made itself. It can hold data of the page, so the owner sees all of it first. */
const asked = ref<{ address: string, site: string, done: (open: boolean) => void } | null>(null)
const openTab = (address: string) => { window.open(address, '_blank', 'noopener,noreferrer') }
/** A click in the menu of Corpo is a fresh click too, but it was not one in this page. */
const wasClicked = (): boolean => !!navigator.userActivation?.isActive && document.activeElement === frame.value
async function openLink({ params: { url } }: Message, done: () => void, refuse: Refuse): Promise<void> {
  if (typeof url !== 'string')
    return refuse('There is no address.', -32602)
  // The page has a process of its own, so its message can be here before the browser says that the click was there.
  const mine = nr
  for (let i = 0; i < 20 && !wasClicked(); i++) await new Promise(done => setTimeout(done, 20))
  if (mine !== nr)
    return
  if (!wasClicked())
    return refuse('An address opens only right after a click of the owner.')
  const place = placeOf(url, props.id)
  if (place) {
    done()
    return void go(place)
  }
  const address = webAddress(url)
  if (!address)
    return refuse('Only addresses that start with http or https can be opened.')
  if (known.has(address.href)) {
    openTab(address.href)
    return done()
  }
  if (address.href.length > MAX_ADDRESS)
    return refuse('This address is too long.')
  if (asked.value)
    return refuse('The owner is asked about another address now.')
  asked.value = { address: address.href, site: address.host, done: yes => yes ? done() : refuse('The owner did not want to open it.') }
}
function decide(open: boolean): void {
  const a = asked.value
  if (!a)
    return
  asked.value = null
  if (open)
    openTab(a.address)
  a.done(open)
}
function backToPage(e: Event): void {
  e.preventDefault()
  guard.allow()
  frame.value?.focus()
}
async function go(place: NonNullable<ReturnType<typeof placeOf>>): Promise<void> {
  if ('to' in place)
    return void router.push(place.to)
  const mine = nr
  const thread = await get<ThreadAnswer>(`/api/threads/${place.thread}`).catch(() => null)
  if (mine === nr && thread)
    await router.push(`/projects/${thread.project.id}/${place.thread}`)
  else if (mine === nr)
    announce('This thread cannot be opened')
}

const { isInside, ...guard } = useFocusGuard(() => frame.value, () => { emit('leave'); return null }, () => punish(THIEF))
watch(dark, d => tell('ui/notifications/host-context-changed', { theme: d ? 'dark' : 'light' }))
useSignal(`/api/plugins/${props.id}/data`, () => tell('corpo/data-changed'))
// An install makes every link from before void, and can take a right away.
useSignal(`/api/plugins/${props.id}/page`, () => void loadAnew('The plugin has changed, so its page is loaded again'))
// The server can be another one now, which does not know the link of this page.
watch(() => connection.notice, away => { if (!away) void loadAnew('Corpo is back, and the page is loaded again') })

/** Closing the tab in the short time between a question and its answer is not a page that hangs. A tab that stands still never gets here. */
const leaving = (): void => { if (link.value && (!pingedAt || performance.now() - pingedAt < 3000)) unnote(props.id) }
window.addEventListener('message', onWindow)
window.addEventListener('pagehide', leaving)
onBeforeUnmount(() => {
  window.removeEventListener('message', onWindow)
  window.removeEventListener('pagehide', leaving)
  // The page said that it was not saved, and the owner went on.
  failed = null
  end()
})
if (hasStopped(props.id))
  state.value = 'asking'
else void load()
const message = computed(() => state.value === 'asking' ? 'This page stopped answering the last time. It can block Corpo in Safari.' : why.value)
</script>

<template>
  <div ref="box" class="relative overflow-hidden" :data-plugin-frame="state">
    <iframe v-if="link" :key="link.nr" ref="frame" :src="link.url" :title="title" sandbox="allow-scripts" referrerpolicy="no-referrer" :class="['size-full border-0', state !== 'shown' && 'invisible']" @load="onLoad" />
    <Loading v-if="state === 'loading'" class="absolute inset-x-0 top-0" />
    <div v-if="state === 'asking' || state === 'ended'" role="alert" class="flex flex-wrap items-center gap-3 border-b px-4 py-3 text-[13px]" data-plugin-off>
      <p class="min-w-56 flex-1">{{ message }}</p>
      <Button size="sm" variant="outline" data-again @click="openAnyway">{{ state === 'asking' ? 'Open it anyway' : 'Open again' }}</Button>
    </div>
    <!-- The frame is another document, so its focus is drawn here. -->
    <span v-show="isInside && state === 'shown'" class="pointer-events-none absolute inset-0 ring-2 ring-ring ring-inset" data-inside />
    <Ask :open="asked !== null" title="Open this address?" says="Corpo did not give this address to the page. The page made it, and it can hold things that the page knows, such as your briefs." yes="Open it" @update:open="decide(false)" @yes="decide(true)" @closed="backToPage">
      <div v-if="asked" class="text-[13px]" data-asked-address><p>It leads to <span class="font-medium [overflow-wrap:anywhere]">{{ asked.site }}</span>:</p><p class="data mt-1.5 max-h-60 overflow-y-auto rounded-md border bg-inset px-3 py-2 [overflow-wrap:anywhere]" tabindex="0">{{ asked.address }}</p></div>
    </Ask>
  </div>
</template>
