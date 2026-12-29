<script setup lang="ts">
import type { ChangeServiceAnswer, KeysAnswer, SearchServiceName, SearchTestResult, ServiceInfo, TestKeyAnswer, TestServiceAnswer } from '../../../../server/src/api-types.ts'
import type { State } from '../../parts/states.ts'
import { AlertCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { computed, watch } from 'vue'
import { announce } from '../../state/announce'
import { when } from '../../state/format'
import { changed, useAnswer } from '../../state/live'
import { useSending, useTyped } from '../../state/sending'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import { keyResults } from '../../parts/key-results'
import Segments from '../../parts/Segments.vue'
import SettingRow from '../../parts/SettingRow.vue'
import StatusLabel from '../../parts/StatusLabel.vue'

/** Who finds the pages. A choice counts once it is saved. */
const props = defineProps<{ plugin: string, service: ServiceInfo }>()
const keys = useAnswer<KeysAnswer>('/api/keys')
const key = computed(() => keys.data?.keys.find(k => k.name === 'tavily'))

const results: Record<SearchTestResult, { status: State, word: string, says: string }> = {
  works: { status: 'ok', word: 'Works', says: '' },
  json_off: { status: 'off', word: 'JSON is off', says: 'SearXNG answers, but it does not give JSON. Add json to search.formats in its settings file and start it again.' },
  blocked: { status: 'off', word: 'No results', says: 'SearXNG answers, but its search engine gives nothing. The engine is blocked or switched off there. Wait a while, then test again.' },
  busy: { status: 'waiting', word: 'Too busy', says: 'SearXNG gets too many requests. Wait a while, then test again.' },
  failing: { status: 'waiting', word: 'An error', says: 'SearXNG answers with an error of its own. Look at its log, or test again later.' },
  unreachable: { status: 'off', word: 'Not reached', says: 'Nobody answers at this address. Check that SearXNG runs and that the address is right.' },
  not_searxng: { status: 'off', word: 'Not a SearXNG', says: 'Something answers at this address, but it is not a SearXNG. Check the address.' },
}
const saysOf = (result: SearchTestResult, n: number | null) => result === 'works' ? `SearXNG works. The test search found ${n} ${n === 1 ? 'page' : 'pages'}.` : results[result].says

/** "=" and what was typed, also when that is nothing. Without it the field shows the server's value. */
const draft = useTyped('search-address')
const pick = useTyped('search-service')
const picked = computed({
  get: () => (pick.value || props.service.chosen) as SearchServiceName,
  set: (s: SearchServiceName) => { pick.value = s === props.service.chosen ? '' : s; saving.problem.value = null },
})
const address = computed({ get: () => draft.value ? draft.value.slice(1) : props.service.address, set: (t: string | number) => { draft.value = `=${t}`; saving.problem.value = null } })
const saving = useSending('search-service')
const testing = useSending('test:search-service')
const testingKey = useSending('test:tavily')
const testBusy = computed(() => testing.busy.value || testingKey.busy.value)
const busy = computed(() => saving.busy.value || testBusy.value)
/** The server says what is wrong with an address. Sending the same again does not help then. */
const wrong = computed(() => saving.problem.value?.code === 'bad_input' ? saving.problem.value.message : '')
const isSaved = computed(() => picked.value === props.service.chosen && (picked.value === 'tavily' || address.value.trim() === props.service.address))
/** Then there is nothing to save and nothing to test. */
const needsKeyFirst = computed(() => isSaved.value && picked.value === 'tavily' && key.value?.saved === false)
const last = computed(() => {
  if (picked.value === 'searxng') {
    const t = props.service.lastTest
    return t && { at: t.at, result: t.result, ...results[t.result], says: saysOf(t.result, t.results) }
  }
  const t = key.value?.lastTest
  return t && { at: t.at, result: t.result, ...keyResults[t.result], says: keyResults[t.result].says('Tavily') }
})
const testProblem = computed(() => picked.value === 'searxng' ? testing.problem.value : testingKey.problem.value)
const about: Record<SearchServiceName, string> = {
  searxng: 'A search server that you run yourself. It needs no key. It passes the search words on to a search engine such as Google.',
  tavily: 'A search service on the internet. It needs a key, and a search costs one credit of your account.',
}

/** What was typed is dropped as soon as the server has the same, so that a change made elsewhere is seen here. */
function settle() {
  if (pick.value === props.service.chosen)
    pick.value = ''
  if (draft.value === `=${props.service.address}`)
    draft.value = ''
}
watch(() => props.service, settle)

async function save() {
  if (busy.value)
    return
  const service = picked.value
  const typed = draft.value
  const saved = await saving.send<ChangeServiceAnswer>(`/api/plugins/${props.plugin}/service`, { service, ...(service === 'searxng' ? { address: address.value.trim() } : {}) })
  if (!saved)
    return
  // The server has one spelling for each address. What was typed while it was on its way stays.
  if (service === 'searxng' && draft.value === typed)
    draft.value = `=${saved.address}`
  settle()
  changed(['/api/plugins', '/api/spend'], saved.asOf)
  await test(service)
}
async function test(service = picked.value) {
  if (service === 'searxng') {
    const done = await testing.send<TestServiceAnswer>(`/api/plugins/${props.plugin}/service/test`)
    if (!done)
      return
    changed(['/api/plugins'], done.asOf)
    return announce(saysOf(done.result, done.results))
  }
  if (key.value?.saved === false)
    return announce('Tavily is saved as the search service. It has no key yet.')
  const done = await testingKey.send<TestKeyAnswer>('/api/keys/tavily/test')
  if (!done)
    return
  changed(['/api/keys', '/api/plugins'], done.asOf)
  announce(keyResults[done.result].says('Tavily'))
}
</script>

<template>
  <section class="border-b" data-name="Search service" :data-chosen="service.chosen">
    <Head as="h3" title="Search service" note="A change counts from the next search" />
    <form class="divide-y divide-border/60 border-t" novalidate autocomplete="off" @submit.prevent="save">
      <SettingRow name="Search with" :note="about[picked]"><Segments v-model="picked" label="Search service" :options="[['searxng', 'SearXNG'], ['tavily', 'Tavily']]" /></SettingRow>
      <div class="flex flex-wrap items-end gap-x-3 gap-y-2 px-4 py-2.5">
        <div v-if="picked === 'searxng'" class="w-80 max-md:w-full"><Label for="search-address" class="text-[13px]">Address of SearXNG</Label><Input id="search-address" v-model="address" type="url" autocapitalize="none" spellcheck="false" maxlength="500" class="mt-1.5 font-mono text-[13px] max-md:text-base" :aria-invalid="!!wrong || undefined" :aria-describedby="wrong ? 'service-wrong' : undefined" /></div>
        <Button type="submit" variant="outline" :disabled="busy || needsKeyFirst">Save and test</Button>
        <span v-if="!isSaved && !busy" class="self-center text-[13px] text-muted-foreground" data-not-saved>Not saved yet</span>
        <p v-if="wrong" id="service-wrong" role="alert" class="flex w-full items-center gap-1.5 text-[13px] text-bad"><AlertCircleIcon class="size-3.5 shrink-0" />{{ wrong }}</p>
        <Failed v-else :problem="saving.problem.value" :busy="busy" what="Not saved." class="w-full" @again="save" />
        <div v-if="testBusy" class="w-full" data-service-test="busy"><StatusLabel status="working" word="Testing" /></div>
        <Failed v-else-if="testProblem" :problem="testProblem" :busy="busy" what="It is saved, but the test did not run." class="w-full" @again="test()" />
        <div v-else-if="isSaved && last" class="w-full" :data-service-test="last.result">
          <p class="flex flex-wrap items-center gap-x-3"><StatusLabel :status="last.status" :word="last.word" /><span class="data text-muted-foreground">Tested {{ when(last.at) }}</span></p>
          <p class="mt-0.5 max-w-2xl text-[13px] text-muted-foreground leading-5">{{ last.says }}</p>
        </div>
        <p v-else-if="needsKeyFirst" class="w-full text-[13px] text-muted-foreground" data-service-test="no-key">Tavily has no key yet. Add it first, then test it here.</p>
        <p v-else-if="isSaved && (picked === 'searxng' || key?.saved)" class="w-full text-[13px] text-muted-foreground" data-service-test="none">Not tested yet.</p>
      </div>
    </form>
  </section>
</template>
