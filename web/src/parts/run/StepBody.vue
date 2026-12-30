<script setup lang="ts">
import type { Step } from '../../../../server/src/api-types.ts'
import { computed } from 'vue'
import { count, money } from '../../state/format'
import { amount } from '../../state/models'
import TextFile from '../TextFile.vue'

/** What one step did, in full: what the model wrote, and the result or the error. */
const props = defineProps<{ step: Step, thread: string }>()
const d = computed(() => props.step.detail)

/** The arguments as the model wrote them. The text of a file stands on its own, so that it can be read. */
const given = computed(() => {
  const json = d.value.arguments
  if (json === null || props.step.kind !== 'tool')
    return { rest: '', path: '', content: '' }
  try {
    const all = JSON.parse(json) as Record<string, unknown>
    const { content, ...rest } = all
    if (typeof content !== 'string')
      return { rest: Object.keys(all).length ? JSON.stringify(all, null, 2) : '', path: '', content: '' }
    return { rest: '', path: typeof rest.path === 'string' ? rest.path : 'content', content }
  }
  catch {
    // Cut in the middle, or not JSON at all. Then it is shown as it is.
    return { rest: json, path: '', content: '' }
  }
})
const u = computed(() => props.step.usage)
const cost = (text: string) => amount(u.value!.costMicros, u.value!.measured, () => text) === 'not measured' ? 'cost not measured' : text
const usage = computed(() => !u.value ? [] : u.value.reserved
  ? [`up to ${count(u.value.tokens)} tokens`, cost(`up to ${money(u.value.costMicros)}`)]
  : [`${count(u.value.tokensIn ?? 0)} tokens in`, ...u.value.tokensCached ? [`${count(u.value.tokensCached)} of them from the cache`] : [], `${count(u.value.tokensOut ?? 0)} out`, cost(money(u.value.costMicros))])
const said = computed(() => props.step.kind !== 'tool')
</script>

<template>
  <div class="space-y-2" data-step-body>
    <TextFile v-if="given.rest" path="Arguments" :text="given.rest" language="json" content-class="max-h-80" data-part="arguments" />
    <TextFile v-if="given.content" :path="given.path" :text="given.content" content-class="max-h-80" data-part="arguments" />
    <p v-if="step.kind === 'question' && d.arguments" class="whitespace-pre-wrap text-sm leading-5 [overflow-wrap:anywhere]" data-part="arguments">{{ d.arguments }}</p>
    <p v-if="said && d.result" class="whitespace-pre-wrap text-sm leading-5 [overflow-wrap:anywhere]" data-part="result"><span v-if="step.kind === 'question'" class="font-medium">You answered: </span>{{ d.result }}</p>
    <TextFile v-else-if="d.result" path="Result" :text="d.result" language="md" content-class="max-h-80" data-part="result" />
    <TextFile v-if="d.error" path="Error" :text="d.error" language="md" class="border-bad/40" content-class="max-h-80" data-part="error" />
    <p v-if="step.state === 'running'" class="data rounded-md border bg-inset px-3 py-2 text-muted-foreground">Waiting for the answer</p>
    <p v-if="d.cut" class="text-muted-foreground text-xs" data-cut>This text is cut. Only the first 20 KB of each part are shown.</p>
    <p v-if="usage.length" class="data flex flex-wrap gap-x-4 text-muted-foreground"><span v-for="x in usage" :key="x">{{ x }}</span></p>
    <RouterLink v-if="step.fileVersionId" :to="{ path: thread, query: { file: step.fileVersionId } }" class="open tap data inline-flex items-center">Open {{ step.target }}</RouterLink>
  </div>
</template>
