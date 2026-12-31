<script setup lang="ts">
import type { SettingKind, SkillSetting } from '../../../../server/src/api-types.ts'
import type { Wrong } from '../../state/skills'
import { PlusIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { nextTick, ref } from 'vue'
import { kinds, MAX } from '../../state/skills'
import Head from '../Head.vue'
import Pick from '../Pick.vue'
import SettingValue from './SettingValue.vue'

/** Builds the settings form of a skill. A new setting has no id yet, the server makes one. */
const settings = defineModel<SkillSetting[]>({ required: true })
defineProps<{ wrong: Wrong | null }>()
const box = ref<HTMLElement | null>(null)
async function add() {
  settings.value.push({ id: '', label: '', kind: 'text', value: '', choices: [] })
  await nextTick()
  box.value?.querySelector<HTMLElement>('li:last-of-type input')?.focus()
}
/** The rows behind a removed one move up, and each field starts again with the text of its row. */
const round = ref(0)
async function drop(i: number) {
  settings.value.splice(i, 1)
  round.value++
  await nextTick()
  box.value?.querySelector<HTMLElement>('[data-add-setting]')?.focus()
}
function turn(s: SkillSetting, kind: SettingKind) {
  s.kind = kind
  s.value = kind === 'yes or no' ? 'no' : kind === 'number' ? '1' : ''
  s.choices = []
}
function choices(s: SkillSetting, text: string) {
  const at = s.choices.indexOf(s.value)
  s.choices = text.split(',').map(c => c.trim())
  // While the word that it starts with is written anew, it stays that word.
  if (!s.choices.includes(s.value))
    s.value = s.choices[at] ?? s.choices[0] ?? ''
}
const name = (s: SkillSetting, i: number) => s.label || `setting ${i + 1}`
</script>

<template>
  <section ref="box" class="pb-3" data-name="Settings form">
    <Head title="Settings" as="h3" :count="`${settings.length} of ${MAX.settings}`" />
    <p class="px-4 pb-2.5 text-[13px] text-muted-foreground">Questions that each agent can have its own answer to. A skill works without them too.</p>
    <ul v-if="settings.length" class="divide-y divide-border/60 border-t">
      <li v-for="(s, i) in settings" :key="`${round} ${i}`" class="space-y-1.5 px-4 py-2.5" :data-setting="i">
        <div class="flex items-center gap-1.5"><Input v-model="s.label" class="flex-1" :aria-label="`Name of setting ${i + 1}`" placeholder="For example, Name of the brand" maxlength="60" autocomplete="off" :aria-invalid="wrong?.at === `setting-${i}` || undefined" /><Button type="button" size="icon-sm" variant="ghost" class="text-muted-foreground" :aria-label="`Remove ${name(s, i)}`" @click="drop(i)"><Trash2Icon class="size-3.5" /></Button></div>
        <div class="flex items-center gap-1.5 text-[13px]"><span class="w-28 shrink-0"><Pick :label="`Kind of ${name(s, i)}`" :model-value="s.kind" :options="kinds" @update:model-value="k => turn(s, k as SettingKind)" /></span><span class="ml-auto shrink-0 text-muted-foreground text-xs">Starts with</span><SettingValue class="w-32" draft :setting="s" :model-value="s.value" :label="`${name(s, i)} starts with`" @update:model-value="v => s.value = v" /></div>
        <Input v-if="s.kind === 'choice'" :default-value="s.choices.join(', ')" :aria-label="`Choices of ${name(s, i)}`" placeholder="Choices, with a comma between them" autocomplete="off" @update:model-value="v => choices(s, String(v))" />
        <p v-if="wrong?.at === `setting-${i}`" role="alert" class="text-[13px] text-bad">{{ wrong.says }}</p>
      </li>
    </ul>
    <div class="border-t px-4 pt-2.5"><Button type="button" size="sm" variant="outline" :disabled="settings.length >= MAX.settings" data-add-setting @click="add"><PlusIcon class="size-3.5" />Add a setting</Button></div>
  </section>
</template>
