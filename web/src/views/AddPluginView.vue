<script setup lang="ts">
import type { CatalogueAnswer, PluginsAnswer } from '../../../server/src/api-types.ts'
import type { Chosen } from '../state/packages'
import { FileArchiveIcon, FolderInputIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Failed from '../parts/Failed.vue'
import Head from '../parts/Head.vue'
import PluginMark from '../parts/PluginMark.vue'
import BackBar from '../shell/BackBar.vue'
import { announce } from '../state/announce'
import { when } from '../state/format'
import { useAnswer } from '../state/live'
import { packFolder, readPackage, useDiscard, useUpload } from '../state/packages'
import { pluginAt } from '../state/plugin-at'

/** Chooses a folder or a .zip file. Nothing is installed here: a good one waits, and its page shows everything in it. What was chosen is only here in memory. */
const route = useRoute()
const router = useRouter()
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
/** The installed plugin that should get a newer version. */
const old = computed(() => plugins.data?.plugins.find(p => p.id === route.query.for && p.origin === 'file'))
const title = computed(() => old.value ? 'Add a newer version' : 'Add a plugin')
useTitle(() => `${title.value} - Corpo`)

const folder = ref<HTMLInputElement | null>(null)
const file = ref<HTMLInputElement | null>(null)
/** Some browsers of phones cannot choose a folder. */
const hasFolders = ref('webkitdirectory' in HTMLInputElement.prototype)

const busy = ref('')
const says = ref('')
/** Kept after a lost connection, and while ten others wait. */
const chosen = shallowRef<Chosen | null>(null)
const { problem, upload } = useUpload()
const mayRetry = computed(() => chosen.value !== null && ['unreachable', 'internal'].includes(problem.value?.code ?? ''))
const isFull = computed(() => problem.value?.code === 'too_many_waiting')
onMounted(() => document.querySelector<HTMLElement>('[data-take]')?.focus())

/** A button that is off for a moment loses the focus. */
async function keepFocus(from?: Element | null) {
  await nextTick()
  if (document.activeElement === document.body)
    (from instanceof HTMLButtonElement && from.isConnected ? from : document.querySelector<HTMLElement>('[data-take]'))?.focus()
}
async function send() {
  busy.value = 'Corpo reads and checks it'
  const done = await upload(chosen.value!)
  if (done) {
    chosen.value = null
    const other = old.value && old.value.id !== done.id ? old.value.id : undefined
    announce('Nothing is installed yet. Read it first.')
    return void await router.push({ path: pluginAt(done.id), state: { added: true, insteadOf: other } })
  }
  busy.value = ''
  await keepFocus()
}
async function take(e: Event, isFolder: boolean) {
  const input = e.target as HTMLInputElement
  const files = [...input.files ?? []]
  const from = document.activeElement
  // Else the same one chosen again would be no change, and nothing would happen.
  input.value = ''
  says.value = ''
  problem.value = null
  chosen.value = null
  thrown.value = ''
  if (!files.length)
    return void (says.value = isFolder ? 'There is no file in this folder.' : 'No file was chosen.')
  if (isFolder && files.every(f => !f.webkitRelativePath)) {
    hasFolders.value = false
    says.value = 'This browser cannot choose a folder. Choose a .zip file of it.'
    return keepFocus()
  }
  busy.value = 'Reading the files'
  const read = await (isFolder ? packFolder(files) : readPackage(files[0]!)).catch(() => 'The files could not be read. Choose them again.')
  if (typeof read !== 'string') {
    chosen.value = read
    return send()
  }
  says.value = read
  busy.value = ''
  await keepFocus(from)
}

// Ten packages wait already. They are listed here, so that there is room for this one.
const catalogue = useAnswer<CatalogueAnswer>(() => isFull.value ? '/api/catalogue' : null)
const waiting = computed(() => catalogue.data?.plugins.filter(p => p.waitingSince !== null) ?? [])
const { busy: throwing, problem: notThrown, discard } = useDiscard()
const thrown = ref('')
const last = ref('')
async function throwAway(id: string) {
  last.value = id
  const it = waiting.value.find(p => p.id === id)
  const name = it?.name ?? id
  if (!await discard(id, it?.checksum ?? null)) {
    if (notThrown.value?.code === 'changed')
      catalogue.reload()
    return
  }
  catalogue.reload()
  thrown.value = `${name} was thrown away. There is room now.`
  await nextTick()
  document.querySelector<HTMLElement>('[data-send-again]')?.focus()
}
</script>

<template>
  <main class="flex flex-col" data-name="Add a plugin">
    <BackBar :title="title" :back="old ? pluginAt(old.id) : '/plugins'" :back-name="old ? `Back to ${old.name}` : 'Back to the plugins'" />
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto w-full max-w-xl px-4 py-16 max-md:py-8" data-choose>
        <h2 class="font-semibold text-lg leading-6 tracking-tight [overflow-wrap:anywhere]">{{ old ? `A newer version of ${old.name}` : 'Add a plugin' }}</h2>
        <p class="mt-1 text-[13px] text-muted-foreground leading-5">{{ hasFolders ? 'Choose the folder of a plugin, or a .zip file of it.' : 'Choose a .zip file of a plugin.' }} Nothing is installed yet, and you read everything in it first.</p>
        <div class="mt-4 flex flex-wrap gap-2"><Button v-if="hasFolders" :disabled="!!busy" data-take data-take-folder @click="folder?.click()"><FolderInputIcon />Choose a folder</Button><Button :variant="hasFolders ? 'outline' : 'default'" :disabled="!!busy" :data-take="hasFolders ? undefined : ''" data-take-zip @click="file?.click()"><FileArchiveIcon />Choose a .zip file</Button></div>
        <input v-if="hasFolders" ref="folder" type="file" webkitdirectory hidden data-folder @change="e => take(e, true)">
        <input ref="file" type="file" accept=".zip,application/zip" hidden data-zip @change="e => take(e, false)">
        <p v-if="busy" role="status" class="mt-4 text-[13px] text-muted-foreground">{{ busy }}</p>
        <Failed v-if="mayRetry" class="mt-4" :problem="problem" :busy="!!busy" what="Not sent." data-choose-problem @again="send" />
        <p v-else-if="says || problem && !thrown" role="alert" class="mt-4 text-[13px] text-bad [overflow-wrap:anywhere]" data-choose-problem>{{ says || problem?.message }}</p>
        <section v-if="isFull" class="mt-4 rounded-md border" data-waiting>
          <div v-if="thrown" class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-4 py-2.5 text-[13px]"><p role="status" class="min-w-48 flex-1 [overflow-wrap:anywhere]">{{ thrown }}</p><Button size="sm" :disabled="!!busy" data-send-again @click="send">Try again</Button></div>
          <Head title="They wait for an install" as="h3" :count="waiting.length" />
          <ul class="divide-y divide-border/60 border-t">
            <li v-for="p in waiting" :key="p.id" class="flex min-h-11 items-center gap-3 px-4 py-1.5 text-[13px]" :data-waits="p.id"><PluginMark :id="p.id" /><span class="flex-1"><RouterLink :to="pluginAt(p.id)" class="open tap inline-flex max-w-full items-center font-medium max-md:min-w-11"><span class="truncate">{{ p.name }}</span></RouterLink><span class="block truncate text-muted-foreground text-xs">{{ p.fileName }}, since {{ when(p.waitingSince!) }}</span></span><Button size="sm" variant="outline" :disabled="throwing" :aria-label="`Throw away ${p.name}`" data-throw-away @click="throwAway(p.id)">Throw away</Button></li>
          </ul>
          <Failed class="border-t px-4 py-2" :problem="notThrown" :busy="throwing" what="Not thrown away." @again="throwAway(last)" />
        </section>
        <p class="mt-4 text-muted-foreground text-xs leading-4">At most 200 files, 1 MB for each file and 5 MB for all.</p>
      </div>
    </div>
  </main>
</template>
