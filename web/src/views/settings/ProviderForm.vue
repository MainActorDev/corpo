<script setup lang="ts">
import type { KeyHeader, ModelInfo, NewModelAnswer, NewProviderAnswer, ProviderFormat, ProviderInfo, SavedAnswer } from '../../../../server/src/api-types.ts'
import { AlertCircleIcon, ExternalLinkIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { computed, ref } from 'vue'
import { post, problemOf } from '../../state/api'
import { draftFor, draftOf, emptyDraft, fieldsOf, formats, presets } from '../../state/models'
import { newId } from '../../state/sending'
import Pick from '../../parts/Pick.vue'
import Segments from '../../parts/Segments.vue'
import ModelFields from './ModelFields.vue'

/**
 * A new provider with its first model, a change of a provider, a new model or a change of one.
 * What is typed lives only here: never in the storage, an address or a message. The key is gone once it is sent.
 */
const props = defineProps<{ kind: 'new' | 'provider' | 'new-model' | 'model', provider?: ProviderInfo, model?: ModelInfo }>()
const emit = defineEmits<{ saved: [asOf: string, modelId: string | null], cancel: [] }>()
const hasProvider = computed(() => props.kind === 'new' || props.kind === 'provider')
const hasModel = computed(() => props.kind !== 'provider')

const format = ref<ProviderFormat>(props.provider?.format ?? 'openai')
const presetId = ref('')
const name = ref(props.provider?.name ?? '')
const address = ref(props.provider?.address ?? '')
const keyHeader = ref<string>(props.provider?.keyHeader ?? 'bearer')
const key = ref('')
const draft = ref(props.model ? draftOf(props.model) : emptyDraft())
const wrong = ref('')
const busy = ref(false)

const preset = computed(() => presets.find(p => p.id === presetId.value))
const services = computed(() => [['', 'Choose one'], ...presets.filter(p => p.id === 'other' || p.address[format.value]).map(p => [p.id, p.name] as const)] as const)
function fill(id: string) {
  presetId.value = id
  const p = preset.value
  name.value = p && p.id !== 'other' ? p.name : ''
  address.value = p?.address[format.value] ?? ''
  keyHeader.value = format.value === 'anthropic' ? p?.keyHeader ?? 'x-api-key' : 'bearer'
  draft.value = p ? draftFor(p, format.value) : emptyDraft()
  wrong.value = ''
}
function setFormat(f: ProviderFormat) {
  format.value = f
  if (props.kind === 'new')
    fill(preset.value?.address[f] || presetId.value === 'other' ? presetId.value : '')
  else keyHeader.value = f === 'anthropic' ? 'x-api-key' : 'bearer'
}
/** A key belongs to one address and one format. */
const moved = computed(() => !!props.provider && (address.value.trim().replace(/\/+$/, '') !== props.provider.address || format.value !== props.provider.format))
const keyNote = computed(() => props.kind === 'new' ? preset.value?.noKey ? 'Leave it empty.' : 'Leave it empty only if the service needs none.'
  : moved.value ? 'A key belongs to one address and one format. Type it again for the new one.' : props.provider?.key === 'saved' ? 'Leave it empty to keep the saved key.' : 'Leave it empty if the service needs none.')

const title = computed(() => ({ 'new': 'Add an AI provider', 'provider': `Change ${props.provider?.name}`, 'new-model': `Add a model of ${props.provider?.name}`, 'model': `Change ${props.model?.name}` })[props.kind])

async function save() {
  if (busy.value)
    return
  const typedKey = key.value.trim()
  const fields = hasModel.value ? fieldsOf(draft.value) : undefined
  wrong.value = hasProvider.value && !name.value.trim() ? 'Type a name for the provider.'
    : hasProvider.value && !address.value.trim() ? 'Type the address of the service.'
      : typedKey && !/^[\x21-\x7E]{8,500}$/.test(typedKey) ? 'That is not a key. A key has 8 to 500 letters, digits and signs, without spaces. Paste it again.'
        : moved.value && props.provider?.key === 'saved' && !typedKey ? 'Type the key again, because the address or the format is new.'
          : typeof fields === 'string' ? fields : ''
  if (wrong.value) {
    if (wrong.value.startsWith('That is not a key'))
      key.value = ''
    return
  }
  busy.value = true
  key.value = ''
  const provider = { name: name.value.trim(), format: format.value, address: address.value, keyHeader: keyHeader.value as KeyHeader }
  const requestId = newId()
  try {
    if (props.kind === 'new') {
      const done = await post<NewProviderAnswer>('/api/providers', { requestId, provider, key: typedKey, model: fields })
      emit('saved', done.asOf, done.modelId)
    }
    else if (props.kind === 'provider') {
      // Without a key in it, the saved one stays. One that needs none says so when it moves, or when its key was removed.
      const none = !typedKey && props.provider!.key !== 'saved' && (moved.value || props.provider!.key === 'removed')
      const done = await post<SavedAnswer>(`/api/providers/${props.provider!.id}`, { requestId, provider, ...typedKey || none ? { key: typedKey } : {} })
      emit('saved', done.asOf, null)
    }
    else if (props.kind === 'new-model') {
      const done = await post<NewModelAnswer>('/api/models', { requestId, providerId: props.provider!.id, model: fields })
      emit('saved', done.asOf, done.modelId)
    }
    else {
      const done = await post<SavedAnswer>(`/api/models/${props.model!.id}`, { requestId, model: fields })
      emit('saved', done.asOf, props.model!.id)
    }
  }
  catch (e) { wrong.value = `Not saved. ${problemOf(e).message}${typedKey ? ' Paste the key again.' : ''}` }
  finally { busy.value = false }
}
</script>

<template>
  <form class="border-b bg-inset px-4 py-3" autocomplete="off" novalidate :data-form="kind" :aria-label="title" @submit.prevent="save">
    <h3 class="font-semibold text-sm">{{ title }}</h3>
    <div v-if="hasProvider" class="mt-2">
      <p class="font-medium text-[13px]">Which format does the service speak?</p>
      <Segments class="mt-1" :model-value="format" :options="[['openai', formats.openai], ['anthropic', formats.anthropic]]" label="Format" @update:model-value="setFormat" />
      <p class="mt-1 text-[13px] text-muted-foreground leading-5">Its documents say so. Most services and local programs speak the OpenAI format. Claude speaks the Anthropic format.</p>
      <div class="mt-3 grid grid-cols-4 gap-x-4 gap-y-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
        <div v-if="kind === 'new'"><Label for="p-preset" class="text-[13px]">Service</Label><Pick id="p-preset" class="mt-1.5" :model-value="presetId" :options="services" @update:model-value="fill" /></div>
        <div><Label for="p-name" class="text-[13px]">Provider name</Label><Input id="p-name" v-model="name" maxlength="60" autocomplete="off" class="mt-1.5 bg-background" /></div>
        <div class="col-span-2 max-sm:col-span-1"><Label for="p-address" class="text-[13px]">Address</Label><Input id="p-address" v-model="address" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" class="mt-1.5 bg-background" /></div>
        <div class="col-span-2 max-sm:col-span-1"><Label for="p-key" class="text-[13px]">Key</Label><Input id="p-key" v-model="key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" class="mt-1.5 bg-background" aria-describedby="p-key-note" /><p id="p-key-note" class="mt-1 text-[13px] text-muted-foreground leading-5">{{ keyNote }} <a v-if="preset?.keyPage" :href="preset.keyPage" target="_blank" rel="noopener noreferrer" class="open tap inline-flex items-center gap-1 text-foreground">Make a key at {{ preset.name }}<ExternalLinkIcon class="size-3" /><span class="sr-only">, opens in a new tab</span></a></p></div>
        <div v-if="format === 'anthropic'"><Label for="p-header" class="text-[13px]">Send the key as</Label><Pick id="p-header" v-model="keyHeader" class="mt-1.5" :options="[['x-api-key', 'x-api-key'], ['bearer', 'Bearer token']]" /></div>
      </div>
      <p v-if="preset?.note" class="mt-2 max-w-3xl text-[13px] text-muted-foreground leading-5" data-preset-note>{{ preset.note }}</p>
    </div>
    <h4 v-if="kind === 'new'" class="mt-4 mb-2 border-t pt-3 font-semibold text-sm">Its first model</h4>
    <ModelFields v-if="hasModel" v-model="draft" :format="format" :class="kind !== 'new' && 'mt-3'" />
    <p v-if="wrong" role="alert" class="mt-3 flex items-center gap-1.5 text-[13px] text-bad"><AlertCircleIcon class="size-3.5 shrink-0" />{{ wrong }}</p>
    <div class="mt-3 flex flex-wrap items-center gap-2"><Button type="submit" :disabled="busy">{{ hasModel ? 'Save and test' : 'Save' }}</Button><Button type="button" variant="ghost" @click="emit('cancel')">Cancel</Button><p v-if="hasModel" class="text-[13px] text-muted-foreground">The test is one tiny real call. It costs a little.</p></div>
  </form>
</template>
