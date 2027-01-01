<script setup lang="ts">
import type { SkillSetting } from '../../../../server/src/api-types.ts'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { ref, watch } from 'vue'
import { isNumber } from '../../state/skills'
import Pick from '../Pick.vue'
import Toggle from '../Toggle.vue'

/** The value of one setting. A list and a switch count at once, a text when the field is left. In a `draft` each letter counts, and the form says what is wrong. */
const props = defineProps<{ setting: SkillSetting, modelValue: string, label: string, draft?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const typed = ref(props.modelValue)
const wrong = ref(false)
watch(() => props.modelValue, v => { typed.value = v })
// At the next letter and not when the field is left: the line would go away under a click on something below it.
watch(typed, v => {
  wrong.value = false
  if (props.draft && v !== props.modelValue)
    emit('update:modelValue', String(v))
})
function done() {
  if (props.draft)
    return
  const text = String(typed.value).trim()
  wrong.value = props.setting.kind === 'number' && !isNumber(text)
  if (wrong.value)
    return
  // 007 is the number 7.
  typed.value = props.setting.kind === 'number' ? String(Number(text)) : text
  if (typed.value !== props.modelValue)
    emit('update:modelValue', typed.value)
}
</script>

<template>
  <span class="flex flex-col items-end gap-1">
    <Pick v-if="setting.kind === 'choice'" :label="label" :model-value="modelValue" :options="setting.choices.filter(Boolean).map(c => [c, c] as const)" @update:model-value="v => emit('update:modelValue', v)" />
    <Toggle v-else-if="setting.kind === 'yes or no'" :label="label" :model-value="modelValue === 'yes'" @update:model-value="v => emit('update:modelValue', v ? 'yes' : 'no')" />
    <Input v-else v-model="typed" :aria-label="label" :aria-invalid="wrong || undefined" :inputmode="setting.kind === 'number' ? 'numeric' : undefined" :class="setting.kind === 'number' ? 'w-20 text-right font-mono' : ''" maxlength="2000" autocomplete="off" @change="done" />
    <span v-if="wrong" role="alert" class="text-right text-bad text-xs">Type a whole number up to 1,000,000.</span>
  </span>
</template>
