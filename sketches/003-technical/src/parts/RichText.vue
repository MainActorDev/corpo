<script setup lang="ts">
import { computed } from 'vue'
import { agents } from '../state'

const props = defineProps<{ text: string }>()
const parts = computed(() => props.text.split(new RegExp(`(@(?:${Object.values(agents).map(a => a.name.replace(/[^\w ]/g, '.')).join('|')}))`)))
</script>

<template>
  <span class="whitespace-pre-wrap break-words"><template v-for="(p, i) in parts" :key="i"><span v-if="i % 2" class="rounded bg-foreground/10 px-1 py-0.5 font-medium">{{ p }}</span><template v-else>{{ p }}</template></template></span>
</template>
