<script setup lang="ts">
/** One line of the token count. In place of the library's four usage rows, which need tokenlens for prices. */
defineProps<{ label: string, tokens: number }>()
</script>

<template>
  <div class="flex items-center justify-between gap-6 text-xs"><span class="text-muted-foreground">{{ label }}</span><span class="data">{{ tokens.toLocaleString('en-US') }}</span></div>
</template>
