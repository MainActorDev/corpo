<script setup lang="ts">
import BackBar from '@web/shell/BackBar.vue'
import Editor from '../parts/Editor.vue'
</script>

<template>
  <main class="flex flex-col"><BackBar title="Write a skill" back="/company/skills" back-name="Back to the skills" /><Editor class="min-h-0 flex-1" /></main>
</template>
