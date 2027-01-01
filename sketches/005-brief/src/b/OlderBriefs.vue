<script setup lang="ts">
import type { BriefInfo } from '../../../../server/src/api-types.ts'
import Head from '@web/parts/Head.vue'
import BriefRow from '../parts/BriefRow.vue'
import { briefAt } from '../place'

defineProps<{ briefs: BriefInfo[], current: string }>()
const emit = defineEmits<{ same: [] }>()
</script>

<template>
  <nav aria-label="All briefs">
    <Head title="Briefs" :count="briefs.length" />
    <ul class="divide-y divide-border/60 border-y"><li v-for="b in briefs" :key="b.id"><RouterLink :to="briefAt(b.id)" :aria-current="b.id === current ? 'page' : undefined" :data-brief-row="b.id" :class="['block px-4 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset', b.id === current ? 'bg-foreground/[0.07] font-medium' : 'hover:bg-foreground/[0.035]']" @click="b.id === current && emit('same')"><BriefRow :brief="b" /></RouterLink></li></ul>
  </nav>
</template>
