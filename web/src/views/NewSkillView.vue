<script setup lang="ts">
import { useTitle } from '@vueuse/core'
import Editor from '../parts/skill/Editor.vue'
import BackBar from '../shell/BackBar.vue'

useTitle('Write a skill - Corpo')
</script>

<template>
  <main class="flex flex-col"><BackBar title="Write a skill" back="/company/skills" back-name="Back to the skills" /><Editor class="min-h-0 flex-1" /></main>
</template>
