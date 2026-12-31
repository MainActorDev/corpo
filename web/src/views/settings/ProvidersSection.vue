<script setup lang="ts">
import type { ModelInfo, ModelsAnswer, ProviderInfo, RemovedAnswer, SavedAnswer, TestModelAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { computed, nextTick, ref } from 'vue'
import { announce } from '../../state/announce'
import { now } from '../../state/clock'
import { count, dollars, timeOf, when } from '../../state/format'
import { changed } from '../../state/live'
import { formats, noModel, pictureSays, restWords, savedModels, testResults } from '../../state/models'
import { useSending } from '../../state/sending'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import Pick from '../../parts/Pick.vue'
import CopyText from '../../parts/run/CopyText.vue'
import SettingRow from '../../parts/SettingRow.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import ProviderForm from './ProviderForm.vue'

/** The providers of the owner, their models, and who thinks with which one. */
const props = defineProps<{ answer: ModelsAnswer }>()
const TOUCHED = ['/api/models', '/api/spend', '/api/limits', '/api/questions']
const modelsOf = (p: ProviderInfo) => props.answer.models.filter(m => m.providerId === p.id)
const providerOf = (m: ModelInfo) => props.answer.providers.find(p => p.id === m.providerId)!
const none = computed(() => noModel(props.answer))

// One form at a time. It opens by itself while there is no provider.
type Form = { kind: 'new' } | { kind: 'provider' | 'new-model', provider: ProviderInfo } | { kind: 'model', provider: ProviderInfo, model: ModelInfo }
const picked = ref<Form | 'closed' | null>(null)
const form = computed<Form | null>(() => picked.value === 'closed' ? null : picked.value ?? (props.answer.providers.length ? null : { kind: 'new' }))
const place = (f: Form | null) => !f ? '' : f.kind === 'new' ? 'new' : f.kind === 'model' ? `model:${f.model.id}` : `${f.kind}:${f.provider.id}`
const open = computed(() => place(form.value))
function show(f: Form | 'closed') {
  const before = open.value
  picked.value = f
  void nextTick(() => {
    if (f === 'closed') document.querySelector<HTMLElement>(`[data-opens="${before}"]`)?.focus()
    else document.querySelector<HTMLElement>('[data-form] :is(input, select)')?.focus()
  })
}
function saved(asOf: string, modelId: string | null) {
  changed(TOUCHED, asOf)
  announce('Saved')
  show('closed')
  if (modelId)
    void test(modelId)
}

const testing = ref('')
const tester = useSending(() => `test-model:${testing.value}`)
/** The model whose last test did not run. */
const failed = ref('')
async function test(id: string) {
  if (tester.busy.value)
    return
  testing.value = id
  failed.value = ''
  const done = await tester.send<TestModelAnswer>(`/api/models/${id}/test`)
  testing.value = ''
  if (!done)
    return void (failed.value = id)
  changed(TOUCHED, done.asOf)
  const m = props.answer.models.find(x => x.id === id)
  if (m)
    announce(testResults[done.result].says(providerOf(m).name, m.name))
}

interface Removal { what: 'key' | 'provider' | 'model', id: string, name: string }
const removing = ref<Removal | null>(null)
const asking = ref(false)
const remover = useSending(() => `remove:${removing.value?.what}:${removing.value?.id}`)
function ask(what: Removal['what'], x: { id: string, name: string }) {
  removing.value = { what, id: x.id, name: x.name }
  remover.problem.value = null
  asking.value = true
}
const loses = computed(() => removing.value?.what === 'key' ? 'Every agent that uses one of its models goes on with its backup, or stops before its next step and asks you for a key.'
  : removing.value?.what === 'provider' ? 'Its key and its models go too. What they cost stays in the numbers.' : 'What it cost stays in the numbers.')
async function remove() {
  const { what, id, name } = removing.value!
  const done = await remover.send<RemovedAnswer>(what === 'key' ? `/api/providers/${id}/key/remove` : `/api/${what}s/${id}/remove`)
  if (!done)
    return
  asking.value = false
  changed(TOUCHED, done.asOf)
  announce(what === 'key' ? `The key of ${name} is removed` : `${name} is removed`)
}

const options = computed(() => savedModels(props.answer))
const defaultName = computed(() => props.answer.models.find(m => m.id === props.answer.defaultModel)?.name ?? '')
const choosing = ref('')
const chooser = useSending(() => `choose-model:${choosing.value}`)
let last: [url: string, content: { agentId: string | null, modelId?: string | null, backup?: string }] = ['', { agentId: null }]
/** Goes up when a choice did not work, so that the list shows again what is true. */
const again = ref(0)
const choose = (agentId: string | null, modelId: string | null) => save('/api/models/choose', { agentId, modelId })
/** For everyone. An agent gets another one on its own page. */
const chooseBackup = (backup: string) => save('/api/models/choose-backup', { agentId: null, backup })
async function save(...what: typeof last) {
  last = what
  choosing.value = what[1].agentId ?? ''
  const done = await chooser.send<SavedAnswer>(...what)
  if (!done)
    return void again.value++
  changed(TOUCHED, done.asOf)
  announce('Saved. It counts from the next model call.')
}
const price = (m: ModelInfo) => m.price ? `$${dollars(m.price.input)} in, $${dollars(m.price.output)} out` : 'no price for each call'
/** The two models for everyone, when they are two. */
const both = computed(() => {
  const { models, defaultModel, defaultBackup } = props.answer
  return defaultModel === defaultBackup ? [] : [defaultModel, defaultBackup].flatMap(id => models.find(m => m.id === id) ?? [])
})
const backupIsDefault = computed(() => !!props.answer.defaultBackup && props.answer.defaultBackup === props.answer.defaultModel)
/** With one model only there is nothing to choose, but a choice from before can be taken back. */
const mayBackUp = computed(() => props.answer.models.length > 1 || !!props.answer.defaultBackup)
/** No event comes at the end of a rest, so the clock of the page ends it. */
const atRest = (m: ModelInfo) => !!m.rest && m.rest.until > now.value
/** A backup that rests too is not passed on to, so nothing is said about it then. */
const passes = (m: ModelInfo) => props.answer.uses.some(u => (u.choice ?? props.answer.defaultModel) === m.id && props.answer.models.some(b => b.id === u.backupNow && !atRest(b)))
const rests = (m: ModelInfo) => atRest(m) ? `Rests until ${timeOf(m.rest!.until)}: ${restWords[m.rest!.reason]}.${passes(m) ? ' New tasks start with their backup.' : ''}` : ''
const found = (m: ModelInfo) => m.found && !m.found.reportsUsage ? ' It does not report how many tokens it used, so every call counts at its highest possible number.' : ''
</script>

<template>
  <section v-if="none && answer.providers.length" class="border-b bg-ask/[0.06] px-4 py-3" data-model-off><h3 class="font-semibold text-sm">No agent can work now</h3><p class="mt-0.5 text-[13px] text-muted-foreground">{{ answer.defaultModel ? 'The key of the default model was removed. Add one below, or choose another default model.' : 'There is a provider, but no model yet. Add one below.' }}</p></section>
  <section data-name="Providers">
    <Head title="Providers" as="h3" :count="answer.providers.length"><Button v-if="open !== 'new'" size="sm" variant="outline" data-opens="new" @click="show({ kind: 'new' })">Add a provider</Button></Head>
    <ProviderForm v-if="form?.kind === 'new'" kind="new" class="border-t" @saved="saved" @cancel="show('closed')" />
    <p v-if="!answer.providers.length && !form" class="border-y px-4 py-3 text-[13px] text-muted-foreground" data-no-providers>There is no AI provider yet. Until there is one, no agent can work.</p>
    <article v-for="p in answer.providers" :key="p.id" class="border-t last:border-b" :data-provider="p.name" :data-key="p.key">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
        <div class="min-w-56 flex-1"><h4 class="font-medium text-sm">{{ p.name }}</h4><p class="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{{ formats[p.format] }}, <span class="data">{{ p.address }}</span></p></div>
        <StatusLabel :status="p.key === 'removed' ? 'off' : 'ok'" :word="p.key === 'saved' ? 'Key saved' : p.key === 'none' ? 'No key needed' : 'Key removed'" />
        <span class="flex flex-wrap justify-end gap-1.5 max-sm:gap-0">
          <Button size="sm" variant="ghost" class="text-muted-foreground" :data-opens="`new-model:${p.id}`" :disabled="open === `new-model:${p.id}`" :aria-label="`Add a model of ${p.name}`" @click="show({ kind: 'new-model', provider: p })">Add a model</Button>
          <Button size="sm" variant="outline" :data-opens="`provider:${p.id}`" :disabled="open === `provider:${p.id}`" :aria-label="`Change ${p.name}`" @click="show({ kind: 'provider', provider: p })">{{ p.key === 'removed' ? 'Add a key' : 'Change' }}</Button>
          <Button v-if="p.key === 'saved'" size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove the key of ${p.name}`" @click="ask('key', p)">Remove key</Button>
          <Button size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove ${p.name}`" @click="ask('provider', p)">Remove</Button>
        </span>
      </div>
      <ProviderForm v-if="form && form.kind !== 'new' && form.kind !== 'model' && form.provider.id === p.id" :key="open" class="border-t" :kind="form.kind" :provider="p" @saved="saved" @cancel="show('closed')" />
      <div v-for="m in modelsOf(p)" :key="m.id" class="border-t border-border/60" :data-model="m.model" :data-result="m.lastTest?.result ?? 'none'">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 pl-8 max-sm:pl-4">
          <div class="min-w-56 flex-1 text-[13px]">
            <p class="flex flex-wrap items-center gap-x-3"><span class="font-medium">{{ m.name }}</span><CopyText :text="m.model" what="the model ID" /></p>
            <p class="text-muted-foreground" data-price>Reads {{ count(m.contextTokens) }} tokens at once. <template v-if="m.price">For a million tokens: {{ price(m) }}.</template><template v-else>No price for each call, so its cost is not measured.</template></p>
            <p v-if="rests(m)" data-rests>{{ rests(m) }}</p>
            <p class="text-muted-foreground" data-reads-pictures>Reads pictures: {{ { yes: 'yes', no: 'no', unknown: 'not known yet' }[m.readsPictures] }}</p>
            <p v-if="pictureSays(m, p.name)" class="text-muted-foreground [overflow-wrap:anywhere]" data-picture-says>{{ pictureSays(m, p.name) }}</p>
          </div>
          <StatusLabel v-if="testing === m.id" status="working" word="Testing" /><StatusLabel v-else-if="m.lastTest" :status="testResults[m.lastTest.result].status" :word="testResults[m.lastTest.result].word" /><span v-else class="text-muted-foreground text-xs">Not tested</span>
          <span class="flex justify-end gap-1.5 max-sm:gap-0">
            <Button size="sm" variant="ghost" class="text-muted-foreground" :disabled="!!testing || p.key === 'removed'" :aria-label="`Test ${m.name}`" @click="test(m.id)">Test</Button>
            <Button size="sm" variant="outline" :data-opens="`model:${m.id}`" :disabled="open === `model:${m.id}`" :aria-label="`Change ${m.name}`" @click="show({ kind: 'model', provider: p, model: m })">Change</Button>
            <Button size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove ${m.name}`" @click="ask('model', m)">Remove</Button>
          </span>
          <p class="basis-full text-[13px] text-muted-foreground" data-test-says><template v-if="testing === m.id">Asking {{ p.name }} with one tiny real call.</template><template v-else-if="m.lastTest">{{ testResults[m.lastTest.result].says(p.name, m.name) }}{{ m.lastTest.status ? ` (code ${m.lastTest.status})` : '' }}{{ found(m) }} <span class="data block">Tested {{ when(m.lastTest.at) }}</span></template><template v-else>Not tested yet.</template></p>
          <Failed v-if="failed === m.id" class="basis-full" :problem="tester.problem.value" :busy="tester.busy.value" what="It is saved, but the test did not run." @again="test(m.id)" />
        </div>
        <ProviderForm v-if="form?.kind === 'model' && form.model.id === m.id" :key="open" class="border-t" kind="model" :provider="p" :model="m" @saved="saved" @cancel="show('closed')" />
      </div>
      <p v-if="!modelsOf(p).length" class="border-t border-border/60 px-4 py-2 pl-8 text-[13px] text-muted-foreground max-sm:pl-4">It has no model yet.</p>
    </article>
    <p v-if="answer.providers.length" class="max-w-3xl px-4 py-3 text-muted-foreground text-xs leading-5">Keys are encrypted on the server, and nobody can read one again. A test is one tiny real call with one tool. It costs a little.</p>
  </section>

  <section v-if="answer.models.length" data-name="By agent">
    <Head title="By agent" as="h3" note="A change counts from the next model call" />
    <div class="divide-y divide-border/60 border-y">
      <SettingRow name="Default for all" note="Agents without a choice of their own use it"><span class="w-64 max-md:w-56"><Pick :key="`default ${again} ${answer.defaultModel}`" label="Default model for all" :model-value="answer.defaultModel ?? ''" :options="options" :disabled="chooser.busy.value" @update:model-value="v => choose(null, v)" /></span></SettingRow>
      <SettingRow v-if="mayBackUp" name="Backup model" :note="`It goes on when the first model has no credit, does not accept the key, is too busy or cannot be reached. An agent can have another one, on its own page.${backupIsDefault ? ' This one is also the default, so it helps only agents with another model.' : ''}`"><span class="w-64 max-md:w-56"><Pick :key="`backup ${again} ${answer.defaultBackup}`" label="Backup model for all" :model-value="answer.defaultBackup ?? 'none'" :options="[['none', 'None'], ...options]" :disabled="chooser.busy.value" @update:model-value="chooseBackup" /></span></SettingRow>
      <SettingRow v-else name="Backup model" note="It goes on when the first model cannot. For that you need a second model."><Button size="sm" variant="outline" :disabled="open === 'new'" @click="show({ kind: 'new' })">Add a second model</Button></SettingRow>
      <SettingRow v-if="both.length === 2" name="For a million tokens" data-both-prices><template #value><span v-for="m in both" :key="m.id" class="[overflow-wrap:anywhere]">{{ m.name }}: <span class="whitespace-nowrap text-muted-foreground">{{ price(m) }}</span></span></template></SettingRow>
      <SettingRow v-for="u in answer.uses" :key="u.agent.id" :name="u.agent.name" :data-use="u.agent.name"><span class="w-64 max-md:w-56"><Pick :key="`${again} ${u.choice}`" :label="`Model of ${u.agent.name}`" :model-value="u.choice ?? ''" :options="[['', `Default, ${defaultName}`], ...options]" :disabled="chooser.busy.value" @update:model-value="v => choose(u.agent.id, v || null)" /></span></SettingRow>
    </div>
    <Failed class="px-4 py-2" :problem="chooser.problem.value" :busy="chooser.busy.value" what="Not saved." @again="save(...last)" />
  </section>

  <Dialog v-model:open="asking">
    <DialogContent class="sm:max-w-md">
      <DialogHeader><DialogTitle>Remove {{ removing?.what === 'key' ? `the key of ${removing.name}` : removing?.name }}?</DialogTitle><DialogDescription data-stops>{{ loses }}</DialogDescription></DialogHeader>
      <Failed :problem="remover.problem.value" :busy="remover.busy.value" what="Not removed." @again="remove" />
      <DialogFooter><DialogClose as-child><Button variant="outline">Keep it</Button></DialogClose><Button variant="destructive" :disabled="remover.busy.value" @click="remove">Yes, remove it</Button></DialogFooter>
    </DialogContent>
  </Dialog>
</template>
