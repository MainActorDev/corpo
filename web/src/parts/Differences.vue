<script setup lang="ts">
import { computed } from 'vue'
import { compare } from '../state/compare'
import { grouped } from '../state/format'
import { asField } from '../state/skills'

/** Which lines of a text go and which come, with a few equal ones around them. Only text, and nothing in it is ever run or drawn. */
const props = defineProps<{ path: string, before: string, after: string }>()
const found = computed(() => compare(asField(props.before), asField(props.after)))
const isOnlyEnds = computed(() => props.before !== props.after && !found.value.gone && !found.value.come)
const word = (n: number, one: string, many: string) => `${grouped(n)} ${n === 1 ? `line ${one}` : `lines ${many}`}`
const looks = { same: 'text-muted-foreground', old: 'bg-bad/[0.08]', new: 'bg-ok/[0.1]' }
const signs = { same: '', old: '−', new: '+' }
const names = { same: '', old: 'Goes: ', new: 'Comes: ' }
</script>

<template>
  <div class="w-full overflow-hidden rounded-md border bg-card" data-differences>
    <div class="flex min-h-8 items-center gap-3 border-b px-3 text-xs"><span class="data flex-1 truncate">{{ path }}</span><span class="data shrink-0 text-muted-foreground">{{ word(found.gone, 'goes', 'go') }}, {{ word(found.come, 'comes', 'come') }}</span></div>
    <p v-if="isOnlyEnds" class="px-3 py-2 text-[13px]">The words are the same. Only the invisible ends of the lines differ.</p>
    <p v-else-if="before === after" class="px-3 py-2 text-[13px]">Nothing differs in this file.</p>
    <div v-else class="code max-h-[70vh] overflow-auto py-1.5" tabindex="0" role="region" :aria-label="`What differs in ${path}`">
      <template v-for="(r, i) in found.rows" :key="i">
        <p v-if="typeof r === 'number'" class="border-y border-border/60 bg-inset px-3 text-muted-foreground" data-gap>{{ grouped(r) }} equal {{ r === 1 ? 'line' : 'lines' }}</p>
        <div v-else :class="['flex pr-3', looks[r.kind]]" :data-line="r.kind">
          <span class="w-9 shrink-0 select-none text-right text-muted-foreground max-md:hidden" aria-hidden="true">{{ r.a }}</span><span class="w-9 shrink-0 select-none text-right text-muted-foreground" aria-hidden="true">{{ r.b ?? (r.kind === 'old' ? '' : r.a) }}</span><span class="w-6 shrink-0 select-none text-center" aria-hidden="true">{{ signs[r.kind] }}</span>
          <span class="flex-1 whitespace-pre-wrap [overflow-wrap:anywhere]"><span class="sr-only">{{ names[r.kind] }}</span>{{ r.text }}<span v-if="r.cut" class="text-muted-foreground"> [{{ grouped(r.cut) }} more characters in this line]</span></span>
        </div>
      </template>
      <p v-if="found.more" class="border-t px-3 pt-1.5" data-more-lines>{{ grouped(found.more) }} more {{ found.more === 1 ? 'line differs' : 'lines differ' }}. They are too many to show here, so read the whole texts.</p>
    </div>
  </div>
</template>
