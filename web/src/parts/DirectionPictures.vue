<script setup lang="ts">
import type { DecisionInfo } from '../../../server/src/api-types.ts'

/** Both pages, small, as the page camera saw them. Without pictures their names and lines stand here. Each picture leads to the large view. */
/** `flat` stands inside another card. `short` leaves out the path, where there is little room. */
const props = defineProps<{ decision: DecisionInfo, to: string, flat?: boolean, short?: boolean }>()
const small = (k: number) => props.decision.directions[k]!.pictures.find(p => p.view === 'laptop')
</script>

<template>
  <div v-if="small(0) && small(1)" :class="flat ? 'grid grid-cols-2 divide-x' : 'grid grid-cols-2 gap-3 max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none]'" data-small-pictures>
    <figure v-for="(d, k) in decision.directions" :key="d.letter" :class="!flat && 'overflow-hidden rounded-md border max-sm:w-[82%] max-sm:shrink-0 max-sm:snap-start'">
      <RouterLink :to="{ path: to, query: { view: d.letter } }" :aria-label="`Open page ${d.letter}, ${d.name}`" :class="['group/small relative block w-full overflow-hidden bg-inset outline-none', flat ? 'aspect-[16/10]' : 'aspect-[16/9]']"><img :src="`/api/pictures/${small(k)!.id}`" alt="" :width="small(k)!.width" :height="small(k)!.height" class="absolute inset-x-0 top-0 h-auto w-full"><span class="absolute inset-0 ring-inset ring-ring group-hover/small:ring-1 group-focus-visible/small:ring-2" /></RouterLink>
      <figcaption :class="['flex h-8 items-center gap-2 border-t px-3 text-[13px]', !flat && 'bg-card']"><span class="font-semibold">{{ d.letter }}</span><span :class="['truncate', flat && 'text-muted-foreground']">{{ d.name }}</span><span v-if="!flat && !short" class="data ml-auto truncate text-muted-foreground max-xl:hidden">{{ d.path }}</span></figcaption>
    </figure>
  </div>
  <ul v-else :class="['space-y-1 text-[13px]', flat && 'px-3 py-2']" data-no-pictures>
    <li v-for="d in decision.directions" :key="d.letter" class="flex gap-2 leading-5"><span class="font-semibold">{{ d.letter }}</span><p class="flex-1 [overflow-wrap:anywhere]"><span class="font-medium">{{ d.name }}.</span> <span class="text-muted-foreground">{{ d.line }}</span></p></li>
  </ul>
</template>
