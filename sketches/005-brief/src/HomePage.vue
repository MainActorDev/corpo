<script setup lang="ts">
import HomeA from './a/HomePage.vue'
import HomeB from './b/HomePage.vue'
import { design } from './place'
</script>

<template><HomeA v-if="design === 'a'" /><HomeB v-else /></template>
