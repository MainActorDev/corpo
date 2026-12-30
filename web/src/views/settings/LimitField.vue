<script setup lang="ts">
import type { ChangeLimitsAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { computed, ref, useId, watch } from 'vue'
import { announce } from '../../state/announce'
import { dollars, grouped, microsOf } from '../../state/format'
import { changed } from '../../state/live'
import { useSending, useTyped } from '../../state/sending'
import Failed from '../../parts/Failed.vue'
import SettingRow from '../../parts/SettingRow.vue'

/** A limit that is typed and then saved: dollars or tokens. */
const props = defineProps<{ field: 'taskTokens' | 'taskMicros' | 'dayMicros', name: string, note?: string, value: number, bounds: { min: number, max: number } }>()
const id = useId()
const isMoney = computed(() => props.field !== 'taskTokens')
const show = (n: number) => isMoney.value ? dollars(n) : grouped(n)
const word = (n: number) => isMoney.value ? `$${dollars(n)}` : `${grouped(n)} tokens`
/** "=" and what was typed, also when that is nothing. Without it the field shows the server's value. */
const draft = useTyped(() => `limit:${props.field}`)
const typed = computed({ get: () => draft.value ? draft.value.slice(1) : show(props.value), set: (t: string | number) => { draft.value = `=${t}`; wrong.value = '' } })
const wrong = ref('')
const { busy, problem, send } = useSending(() => `limit:${props.field}`)
const read = (text: string): number | undefined => isMoney.value ? microsOf(text) : /^(\d+|\d{1,3}(,\d{3})+)$/.test(text.trim()) ? Number(text.replaceAll(',', '')) : undefined
const differs = computed(() => read(typed.value) !== props.value)
/** What was saved, until the server's answer has it. Without this the field would show the old value for a moment. */
const saved = ref('')
watch(() => props.value, () => {
  if (saved.value && draft.value === saved.value)
    draft.value = ''
  saved.value = ''
}, { flush: 'sync' })

async function save() {
  const n = read(typed.value)
  const { min, max } = props.bounds
  wrong.value = n === undefined ? isMoney.value ? 'Type an amount in dollars, such as 1.50.' : 'Type a whole number, such as 500,000.'
    : n < min ? `The smallest is ${word(min)}.` : n > max ? `The largest is ${word(max)}.` : ''
  if (wrong.value || n === undefined)
    return
  const sent = draft.value
  const answer = await send<ChangeLimitsAnswer>('/api/limits', { limits: { [props.field]: n } })
  if (!answer)
    return
  // What was typed while it was on its way stays.
  if (props.value !== n)
    saved.value = sent
  else if (draft.value === sent)
    draft.value = ''
  announce(`${props.name}: ${word(n)} saved`)
  changed(['/api/limits', '/api/spend'], answer.asOf)
}
</script>

<template>
  <div>
    <SettingRow :name="name" :note="note">
      <form class="flex items-center gap-2" novalidate :data-limit="field" @submit.prevent="save">
        <span v-if="isMoney" class="data text-muted-foreground" aria-hidden="true">$</span>
        <Input :id="id" v-model="typed" :aria-label="isMoney ? `${name}, in dollars` : `${name}, in tokens`" :inputmode="isMoney ? 'decimal' : 'numeric'" autocomplete="off" maxlength="20" :class="['text-right font-mono text-[13px] max-md:text-base', isMoney ? 'w-28' : 'w-32']" :aria-invalid="!!wrong || undefined" :aria-describedby="wrong ? `${id}-wrong` : undefined" />
        <Button type="submit" size="sm" variant="outline" :disabled="busy || !differs || (!!saved && saved === draft)">Save</Button>
      </form>
    </SettingRow>
    <p v-if="wrong" :id="`${id}-wrong`" role="alert" class="px-4 pb-2 text-right text-[13px] text-bad">{{ wrong }}</p>
    <Failed :problem="problem" :busy="busy" what="Not saved." class="px-4 pb-2" @again="save" />
  </div>
</template>
