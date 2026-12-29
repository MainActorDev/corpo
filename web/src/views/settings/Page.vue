<script setup lang="ts">
/** One part of Settings: its name, the numbers that matter, then rows. */
defineProps<{ title: string, note?: string, facts?: (readonly [string, string])[] }>()
</script>

<template>
  <div class="pb-16">
    <header class="flex min-h-16 flex-wrap items-center gap-x-8 gap-y-2 border-b px-4 py-3">
      <div class="min-w-48 flex-1"><h2 class="font-semibold text-lg leading-6 tracking-tight">{{ title }}</h2><p v-if="note" class="text-[13px] text-muted-foreground leading-5">{{ note }}</p></div>
      <dl v-if="facts" class="flex divide-x max-md:w-full"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 last:pr-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[15px]!" :data-fact="k">{{ v }}</dd></div></dl>
      <slot name="action" />
    </header>
    <slot />
  </div>
</template>
