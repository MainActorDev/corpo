<script setup lang="ts">
import { onMounted, ref } from 'vue'

const status = ref('Connecting to the server')

onMounted(async () => {
  try {
    const res = await fetch('/api/health')
    status.value = res.ok ? 'Server is running' : 'Server answered with an error'
  } catch {
    status.value = 'Server is not reachable'
  }
})
</script>

<template>
  <main class="grid min-h-dvh place-content-center gap-1 bg-neutral-950 text-center text-neutral-100">
    <h1 class="text-xl font-medium">Corpo</h1>
    <p role="status" class="text-sm text-neutral-400">{{ status }}</p>
  </main>
</template>
