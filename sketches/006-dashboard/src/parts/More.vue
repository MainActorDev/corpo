<script setup lang="ts">
/** The way from a short list to all of it. */
defineProps<{ to: string }>()
</script>

<template><RouterLink :to="to" class="open tap flex shrink-0 items-center text-muted-foreground text-xs hover:text-foreground"><slot /></RouterLink></template>
