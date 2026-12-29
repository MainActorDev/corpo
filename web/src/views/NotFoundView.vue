<script setup lang="ts">
import { useTitle } from '@vueuse/core'
import NotFound from '../parts/NotFound.vue'
import PageBar from '../shell/PageBar.vue'

useTitle('Not found - Corpo')
</script>

<template>
  <main class="flex flex-col">
    <PageBar><h1 class="font-semibold text-sm">Corpo</h1></PageBar>
    <NotFound what="There is no page at this address." to="/" back="Go to the start" />
  </main>
</template>
