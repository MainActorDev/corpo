<script setup lang="ts">
import type { Field, Kind, Wrong } from '../skills'
import { PlusIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import Head from '@web/parts/Head.vue'
import Pick from '@web/parts/Pick.vue'
import { nextTick, ref } from 'vue'
import { kinds, MAX } from '../skills'
import SettingValue from './SettingValue.vue'

/** Builds the settings form of a skill. */
const form = defineModel<Field[]>({ required: true })
defineProps<{ wrong: Wrong | null }>()
const box = ref<HTMLElement | null>(null)
async function add() {
  form.value.push({ id: '', label: '', kind: 'text', value: '', choices: [] })
  await nextTick()
  box.value?.querySelector<HTMLElement>('li:last-of-type input')?.focus()
}
function turn(f: Field, kind: Kind) {
  f.kind = kind
  f.value = kind === 'yesno' ? 'no' : kind === 'number' ? '1' : ''
  f.choices = []
}
function choices(f: Field, text: string) {
  f.choices = text.split(',').map(c => c.trim())
  if (!f.choices.includes(f.value)) f.value = f.choices[0] ?? ''
}
const name = (f: Field, i: number) => f.label || `setting ${i + 1}`
</script>

<template>
  <section ref="box" class="pb-3" data-name="Settings form">
    <Head title="Settings" as="h3" :count="`${form.length} of ${MAX.fields}`" />
    <p class="px-4 pb-2.5 text-[13px] text-muted-foreground">Questions that each agent can have its own answer to. A skill works without them too.</p>
    <ul v-if="form.length" class="divide-y divide-border/60 border-t">
      <li v-for="(f, i) in form" :key="i" class="space-y-1.5 px-4 py-2.5" :data-setting="i">
        <div class="flex items-center gap-1.5"><Input v-model="f.label" class="flex-1" :aria-label="`Name of setting ${i + 1}`" placeholder="For example, Name of the brand" maxlength="80" autocomplete="off" :aria-invalid="wrong?.at === `form-${i}` || undefined" /><Button type="button" size="icon-sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove ${name(f, i)}`" @click="form.splice(i, 1)"><Trash2Icon class="size-3.5" /></Button></div>
        <div class="flex items-center gap-1.5 text-[13px]"><span class="w-28 shrink-0"><Pick :label="`Kind of ${name(f, i)}`" :model-value="f.kind" :options="kinds" @update:model-value="k => turn(f, k as Kind)" /></span><span class="ml-auto shrink-0 text-muted-foreground text-xs">Starts with</span><SettingValue class="w-32" :field="f" :model-value="f.value" :label="`${name(f, i)} starts with`" @update:model-value="v => f.value = v" /></div>
        <Input v-if="f.kind === 'choice'" :model-value="f.choices.join(', ')" :aria-label="`Choices of ${name(f, i)}`" placeholder="Choices, with a comma between them" maxlength="300" autocomplete="off" @change="(e: Event) => choices(f, (e.target as HTMLInputElement).value)" />
        <p v-if="wrong?.at === `form-${i}`" role="alert" class="text-[13px] text-bad">{{ wrong.says }}</p>
      </li>
    </ul>
    <div class="border-t px-4 pt-2.5"><Button type="button" size="sm" variant="outline" :disabled="form.length >= MAX.fields" data-add-setting @click="add"><PlusIcon class="size-3.5" />Add a setting</Button></div>
  </section>
</template>
