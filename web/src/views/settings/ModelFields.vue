<script setup lang="ts">
import type { ProviderFormat } from '../../../../server/src/api-types.ts'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { efforts, type Draft } from '../../state/models'
import Pick from '../../parts/Pick.vue'
import Segments from '../../parts/Segments.vue'

/** What Corpo must know about a model. Used for a new provider, a new model and a change. */
const draft = defineModel<Draft>({ required: true })
defineProps<{ format: ProviderFormat }>()
const choices = [['yes', 'Known price'], ['no', 'No price for each call']] as const
const reasoning = [['', 'As the model does it'], ...efforts.map(e => [e, e] as const)] as const
</script>

<template>
  <div class="grid grid-cols-4 gap-x-4 gap-y-3 max-lg:grid-cols-2 max-sm:grid-cols-1" data-model-fields>
    <div><Label for="m-model" class="text-[13px]">Model ID</Label><Input id="m-model" v-model="draft.model" autocomplete="off" autocapitalize="none" spellcheck="false" class="mt-1.5 bg-background" /></div>
    <div><Label for="m-name" class="text-[13px]">Shown name</Label><Input id="m-name" v-model="draft.name" autocomplete="off" maxlength="60" class="mt-1.5 bg-background" /></div>
    <div><Label for="m-context" class="text-[13px]">Can read at once, in tokens</Label><Input id="m-context" v-model="draft.context" inputmode="numeric" autocomplete="off" class="mt-1.5 bg-background" /></div>
    <div><Label for="m-output" class="text-[13px]">Longest answer, in tokens</Label><Input id="m-output" v-model="draft.output" inputmode="numeric" autocomplete="off" class="mt-1.5 bg-background" /></div>
    <div class="col-span-full">
      <p class="font-medium text-[13px]">Price</p>
      <Segments v-model="draft.priced" class="mt-1" :options="choices" label="Price" />
      <p class="mt-1 text-[13px] text-muted-foreground leading-5" data-price-note>{{ draft.priced === 'no' ? 'For a plan or a model on this machine. Its cost shows as not measured, and the money limits cannot stop it. The time and token limits still do.' : draft.priced === 'yes' ? 'In dollars for a million tokens, from the price list of the provider.' : 'Choose one. Corpo never guesses a price.' }}</p>
    </div>
    <template v-if="draft.priced === 'yes'">
      <div><Label for="m-in" class="text-[13px]">Text in</Label><Input id="m-in" v-model="draft.priceIn" inputmode="decimal" autocomplete="off" class="mt-1.5 bg-background" /></div>
      <div><Label for="m-cached" class="text-[13px]">Text in, from the cache</Label><Input id="m-cached" v-model="draft.priceCached" inputmode="decimal" autocomplete="off" class="mt-1.5 bg-background" /></div>
      <div><Label for="m-out" class="text-[13px]">Text out</Label><Input id="m-out" v-model="draft.priceOut" inputmode="decimal" autocomplete="off" class="mt-1.5 bg-background" /></div>
      <div><Label for="m-write" class="text-[13px]">Writing the cache, if it costs extra</Label><Input id="m-write" v-model="draft.priceWrite" inputmode="decimal" autocomplete="off" class="mt-1.5 bg-background" /></div>
    </template>
    <div><Label for="m-effort" class="text-[13px]">Reasoning effort</Label><Pick id="m-effort" v-model="draft.effort" class="mt-1.5" :options="reasoning" /></div>
    <div class="col-span-2 max-sm:col-span-1"><Label for="m-extra" class="text-[13px]">Extra request fields, as JSON</Label><Input id="m-extra" v-model="draft.extra" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="Usually empty" class="mt-1.5 bg-background" /></div>
    <div v-if="format === 'anthropic'"><Label for="m-cache" class="text-[13px]">Prompt cache</Label><Pick id="m-cache" class="mt-1.5" :model-value="draft.promptCache ? 'on' : 'off'" :options="[['on', 'On'], ['off', 'Off']]" @update:model-value="v => draft.promptCache = v === 'on'" /></div>
  </div>
</template>
