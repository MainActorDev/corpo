<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ text: string }>()
const parts = computed(() => props.text.split(/(@(?:Researcher|Product Manager|Designer|Coordinator))/))
</script>

<template>
  <span class="whitespace-pre-wrap break-words"><template v-for="(p, i) in parts" :key="i"><span v-if="i % 2" class="font-medium text-primary">{{ p }}</span><template v-else>{{ p }}</template></template></span>
</template>
