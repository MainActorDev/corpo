<script setup lang="ts">
import type { KeyInfo, KeyName, KeysAnswer, KeyTestResult, ModelsAnswer, PluginsAnswer, RemoveKeyAnswer, SaveKeyAnswer, TestKeyAnswer } from '../../../../server/src/api-types.ts'
import type { State } from '../../parts/states.ts'
import { AlertCircleIcon, ExternalLinkIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { announce } from '../../state/announce'
import { post, problemOf } from '../../state/api'
import { when } from '../../state/format'
import { changed, useAnswer } from '../../state/live'
import { newId, useSending } from '../../state/sending'
import Failed from '../../parts/Failed.vue'
import Loading from '../../parts/Loading.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import Page from './Page.vue'

const answer = useAnswer<KeysAnswer>('/api/keys')
const models = useAnswer<ModelsAnswer>('/api/models')
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
// No event tells when a key was used.
onMounted(answer.reload)
const keys = computed(() => answer.data?.keys ?? [])
const key = (name: KeyName) => keys.value.find(k => k.name === name)
const TOUCHED = ['/api/keys', '/api/models', '/api/plugins']

const service: Record<KeyName, { name: string, page: string, what: string }> = {
  zai: { name: 'z.ai', page: 'https://z.ai/manage-apikey/apikey-list', what: 'It must be a pay-as-you-go key, with credit on the account. Do not use a key of the Coding Plan: its terms do not allow this use.' },
  tavily: { name: 'Tavily', page: 'https://app.tavily.com', what: 'A search costs one credit of your Tavily account.' },
}
const results: Record<KeyTestResult, { status: State, word: string, says: (who: string) => string }> = {
  works: { status: 'ok', word: 'Works', says: who => `${who} accepted the key. This does not show whether the account has credit.` },
  refused: { status: 'off', word: 'Refused', says: who => `${who} did not accept this key. Check that you copied all of it, or make a new one.` },
  unclear: { status: 'waiting', word: 'Not clear', says: who => `${who} answered, but did not say whether the key is right. Test it again later.` },
  unreachable: { status: 'waiting', word: 'Not reached', says: who => `${who} could not be reached, so the key is not tested. Check that the server is connected to the internet, then test again.` },
}

// The field. What is typed lives only here: never in the storage, an address or a message, and it is gone once it is sent.
const picked = ref<KeyName | 'none' | null>(null)
/** Opens by itself while the first key is missing. */
const editing = computed<KeyName | null>(() => picked.value === 'none' ? null : picked.value ?? (key('zai')?.saved === false ? 'zai' : null))
const typed = ref('')
const wrong = ref('')
const saving = ref(false)
function edit(name: KeyName | 'none') {
  const before = editing.value
  picked.value = name
  typed.value = ''
  wrong.value = ''
  void nextTick(() => {
    const field = document.getElementById('key-value')
    if (field && name !== 'none') field.focus()
    else if (before) document.querySelector<HTMLElement>(`[data-secret=${before}] [data-edit]`)?.focus()
  })
}
async function save() {
  const name = editing.value
  const value = typed.value.trim()
  if (!name || saving.value || !value)
    return
  if (!/^[\x21-\x7E]{8,500}$/.test(value)) {
    typed.value = ''
    return void (wrong.value = 'That is not a key. A key has 8 to 500 letters, digits and signs, without spaces. Paste it again.')
  }
  saving.value = true
  wrong.value = ''
  typed.value = ''
  try {
    const saved = await post<SaveKeyAnswer>(`/api/keys/${name}`, { requestId: newId(), key: value })
    changed(TOUCHED, saved.asOf)
    edit('none')
    void test(name)
  }
  catch (e) {
    wrong.value = `The key was not saved. ${problemOf(e).message} Paste it again.`
    void nextTick(() => document.getElementById('key-value')?.focus())
  }
  finally { saving.value = false }
}

const testing = reactive<Record<KeyName, ReturnType<typeof useSending>>>({ zai: useSending('test:zai'), tavily: useSending('test:tavily') })
async function test(name: KeyName) {
  const done = await testing[name].send<TestKeyAnswer>(`/api/keys/${name}/test`)
  if (!done)
    return
  changed(TOUCHED, done.asOf)
  announce(results[done.result].says(service[name].name))
}

const removing = ref<KeyName>('zai')
const asking = ref(false)
const { busy, problem, send } = useSending(() => `remove:${removing.value}`)
const list = (names: string[]) => names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
/** Who feels it when this key is gone. */
const stops = computed(() => {
  if (removing.value === 'zai')
    return `${list([...models.data?.models.flatMap(m => m.agents.map(a => a.name)) ?? [], 'Coordinator'])} stop before their next step and ask you for a key.`
  const who = plugins.data?.plugins.flatMap(p => p.agents.filter(a => a.allowed).map(a => a.name)) ?? []
  return who.length ? `${list(who)} can no longer search the web. The work goes on without it.` : 'No agent may search the web now, so nothing stops.'
})
async function remove() {
  const name = removing.value
  const done = await send<RemoveKeyAnswer>(`/api/keys/${name}/remove`)
  if (!done)
    return
  asking.value = false
  changed(TOUCHED, done.asOf)
  announce(`The key of ${service[name].name} is removed`)
  await nextTick()
  document.querySelector<HTMLElement>(`[data-secret=${name}] [data-edit]`)?.focus()
}
const last = (k: KeyInfo) => k.saved ? k.lastUsedAt === null ? 'never' : when(k.lastUsedAt) : ''
</script>

<template>
  <Page title="Secrets" note="Agents use them without seeing them. Nobody can read a value again, not even you.">
    <form v-if="editing" class="border-b bg-inset px-4 py-3" data-key-form :data-for="editing" autocomplete="off" @submit.prevent="save">
      <div class="flex flex-wrap items-end gap-3">
        <div class="w-96 max-sm:w-full"><Label for="key-value" class="text-[13px]">{{ key(editing)?.saved ? `New key of ${service[editing].name}` : `Key of ${service[editing].name}` }}</Label><Input id="key-value" v-model="typed" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" class="mt-1.5 bg-background" :aria-invalid="!!wrong || undefined" aria-describedby="key-help" /></div>
        <Button type="submit" :disabled="saving || !typed.trim()">Save and test</Button><Button type="button" variant="ghost" @click="edit('none')">Cancel</Button>
      </div>
      <p v-if="wrong" role="alert" class="mt-2 flex items-center gap-1.5 text-[13px] text-bad"><AlertCircleIcon class="size-3.5 shrink-0" />{{ wrong }}</p>
      <p id="key-help" class="mt-2 max-w-2xl text-[13px] text-muted-foreground leading-5">{{ service[editing].what }} <a :href="service[editing].page" target="_blank" rel="noopener noreferrer" class="open tap inline-flex items-center gap-1 text-foreground">Make a key at {{ service[editing].name }}<ExternalLinkIcon class="size-3" /><span class="sr-only">, opens in a new tab</span></a></p>
    </form>
    <Loading v-if="!answer.data" :problem="answer.problem" @retry="answer.reload" />
    <table v-else class="rows border-b" data-name="Secrets">
      <thead><tr class="border-t-0!"><th>Name</th><th class="max-lg:hidden">Used for</th><th class="max-lg:hidden">Added</th><th class="max-lg:hidden">Last used</th><th class="max-sm:hidden">Last test</th><th><span class="sr-only">Change</span></th></tr></thead>
      <tbody v-for="k in keys" :key="k.name" :data-secret="k.name" :data-saved="k.saved">
        <tr class="h-11 border-t border-border/65 first:border-t-0">
          <td class="data font-medium">{{ k.name }}</td><td class="text-muted-foreground max-lg:hidden">{{ k.usedFor }}</td>
          <td class="data text-muted-foreground max-lg:hidden">{{ k.addedAt === null ? '' : when(k.addedAt) }}</td><td class="data text-muted-foreground max-lg:hidden">{{ last(k) }}</td>
          <td class="max-sm:hidden"><StatusLabel v-if="testing[k.name].busy" status="working" word="Testing" /><StatusLabel v-else-if="!k.saved" status="off" word="Not saved" /><StatusLabel v-else-if="k.lastTest" :status="results[k.lastTest.result].status" :word="results[k.lastTest.result].word" /><span v-else class="text-muted-foreground text-xs">Not tested</span></td>
          <td class="num"><span class="flex justify-end gap-1.5 max-sm:gap-0">
            <Button v-if="k.saved" size="sm" variant="ghost" class="text-muted-foreground" :disabled="testing[k.name].busy" :aria-label="`Test the key of ${service[k.name].name}`" @click="test(k.name)">Test</Button>
            <Button v-if="k.saved || editing !== k.name" size="sm" variant="outline" data-edit :aria-label="`${k.saved ? 'Replace' : 'Add'} the key of ${service[k.name].name}`" @click="edit(k.name)">{{ k.saved ? 'Replace' : 'Add key' }}</Button>
            <Button v-if="k.saved" size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove the key of ${service[k.name].name}`" @click="removing = k.name; asking = true">Remove</Button>
          </span></td>
        </tr>
        <tr class="border-t-0! hover:bg-transparent!"><td colspan="6" class="h-auto! whitespace-normal pb-2.5! text-[13px] text-muted-foreground">
          <p class="lg:hidden">{{ k.usedFor }}.</p>
          <p v-if="k.saved" class="data lg:hidden">added {{ when(k.addedAt!) }}, last used {{ last(k) }}</p>
          <p v-if="testing[k.name].busy" data-test-says>Asking {{ service[k.name].name }} whether the key works.</p>
          <p v-else-if="k.lastTest" data-test-says :data-result="k.lastTest.result"><span class="data">{{ when(k.lastTest.at) }}</span> {{ results[k.lastTest.result].says(service[k.name].name) }}</p>
          <p v-else-if="k.saved" data-test-says>Saved, and not tested yet.</p>
          <p v-else data-test-says>{{ k.name === 'zai' ? 'Not saved. No agent can work without it.' : 'Not saved. Agents work without web search.' }}</p>
          <Failed :problem="testing[k.name].problem" :busy="testing[k.name].busy" what="The key is saved, but the test did not run." class="mt-1" @again="test(k.name)" />
        </td></tr>
      </tbody>
    </table>
    <p class="max-w-3xl px-4 py-3 text-muted-foreground text-xs leading-5">Values are encrypted on the server. A test asks only whether the service knows the key: it costs nothing, and it does not show how much credit is left. A test that does not work never removes a key.</p>
    <Dialog v-model:open="asking">
      <DialogContent class="sm:max-w-md">
        <DialogHeader><DialogTitle>Remove the key of {{ service[removing].name }}?</DialogTitle><DialogDescription data-stops>{{ stops }} You can add a key again at any time.</DialogDescription></DialogHeader>
        <Failed :problem="problem" :busy="busy" what="Not removed." @again="remove" />
        <DialogFooter><DialogClose as-child><Button variant="outline">Keep it</Button></DialogClose><Button variant="destructive" :disabled="busy" @click="remove">Remove the key</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </Page>
</template>
