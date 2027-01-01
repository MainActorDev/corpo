<script setup lang="ts">
import Head from '../../parts/Head.vue'

/** One card of the dashboard: a border, a line with its name, and the content up to the edge. */
defineProps<{ id: string, title: string, note?: string }>()
</script>

<template>
  <section class="[&_h2]:font-semibold [&_h2]:text-sm @container flex flex-col overflow-hidden rounded-lg border bg-card data-found:border-ring" :aria-label="title" :data-card="id">
    <Head :title="title" :note="note"><slot name="link" /></Head>
    <slot />
  </section>
</template>
