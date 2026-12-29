<script setup lang="ts">
/** What the Researcher has so far, named, and what is still missing. */
defineProps<{ wide?: boolean }>()
const found = [
  { name: 'Short demo first', from: 'Database tool', look: 'demo' },
  { name: 'One big number', from: 'Build tool', look: 'number' },
  { name: 'Problem first', from: 'Testing tool', look: 'words' },
]
</script>

<template>
  <ul :class="wide ? 'grid grid-cols-5 gap-3 max-sm:grid-cols-1' : 'space-y-2'" aria-label="Examples found so far" data-name="Examples found so far">
    <li v-for="f in found" :key="f.name" :class="['flex gap-3', wide ? 'sm:flex-col sm:gap-2' : 'items-center']">
      <span :class="['flex shrink-0 flex-col gap-1 overflow-hidden rounded-md bg-card p-1.5 ring-1 ring-border', wide ? 'h-12 w-18 sm:h-20 sm:w-full sm:p-2.5' : 'h-12 w-18']" aria-hidden="true">
        <template v-if="f.look === 'demo'"><span class="h-1 w-2/3 rounded-full bg-foreground/70" /><span class="flex flex-1 gap-1 rounded-sm bg-foreground/80 p-1"><span class="w-1/4 rounded-[1px] bg-background/30" /><span class="flex-1 rounded-[1px] bg-background/60" /></span></template>
        <template v-else-if="f.look === 'number'"><span class="flex flex-1 items-center font-semibold text-xl leading-none tracking-tighter">10x</span><span class="h-1 w-3/4 rounded-full bg-foreground/25" /></template>
        <template v-else><span class="h-1.5 rounded-full bg-foreground/70" /><span class="h-1.5 w-2/3 rounded-full bg-foreground/70" /><span class="mt-auto h-1 rounded-full bg-foreground/25" /><span class="h-1 w-5/6 rounded-full bg-foreground/25" /></template>
      </span>
      <span class="flex-1"><span class="block font-medium text-sm leading-tight">{{ f.name }}</span><span class="block text-muted-foreground text-xs">{{ f.from }}</span></span>
    </li>
    <li v-for="n in 2" :key="n" :class="['flex gap-3 text-muted-foreground', wide ? 'sm:flex-col sm:gap-2' : 'items-center']">
      <span :class="['shrink-0 rounded-md border border-dashed border-foreground/25', wide ? 'h-12 w-18 sm:h-20 sm:w-full' : 'h-12 w-18']" aria-hidden="true" />
      <span class="flex-1 text-sm leading-tight">Example {{ n + 3 }}<span class="block text-xs">Not found yet</span></span>
    </li>
  </ul>
</template>
