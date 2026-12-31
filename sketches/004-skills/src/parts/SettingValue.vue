<script setup lang="ts">
import type { Field } from '../skills'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import Pick from '@web/parts/Pick.vue'
import Toggle from '@web/parts/Toggle.vue'
import { ref, watch } from 'vue'

/** The value of one setting. A list and a switch count at once, a text when the field is left. */
const props = defineProps<{ field: Field, modelValue: string, label: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const typed = ref(props.modelValue)
const wrong = ref(false)
watch(() => props.modelValue, v => { typed.value = v })
function done() {
  wrong.value = props.field.kind === 'number' && !/^\d+$/.test(typed.value.trim())
  if (!wrong.value && typed.value !== props.modelValue)
    emit('update:modelValue', typed.value.trim())
}
</script>

<template>
  <span class="flex flex-col items-end gap-1">
    <Pick v-if="field.kind === 'choice'" :label="label" :model-value="modelValue" :options="field.choices.filter(Boolean).map(c => [c, c] as const)" @update:model-value="v => emit('update:modelValue', v)" />
    <Toggle v-else-if="field.kind === 'yesno'" :label="label" :model-value="modelValue === 'yes'" @update:model-value="v => emit('update:modelValue', v ? 'yes' : 'no')" />
    <Input v-else v-model="typed" :aria-label="label" :aria-invalid="wrong || undefined" :inputmode="field.kind === 'number' ? 'numeric' : undefined" :class="field.kind === 'number' ? 'w-20 text-right font-mono' : ''" maxlength="200" autocomplete="off" @change="done" />
    <span v-if="wrong" role="alert" class="text-bad text-xs">Type a whole number.</span>
  </span>
</template>
