<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

/** Shows a new answer word by word, once. */
const props = defineProps<{ text: string, stream?: boolean }>()
const words = props.text.split(' ')
const shown = ref(props.stream && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : words.length)
const timer = setInterval(() => shown.value < words.length ? shown.value++ : clearInterval(timer), 70)
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <span>{{ words.slice(0, shown).join(' ') }}</span>
</template>
