<script setup lang="ts">
import BackBar from '@web/shell/BackBar.vue'
import { useRoute } from 'vue-router'
import ImportCheck from '../parts/ImportCheck.vue'
import ImportChoose from '../parts/ImportChoose.vue'

const route = useRoute()
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="route.query.check ? 'Read it before you save' : 'Import a skill'" :back="route.query.check ? '/company/skills/import' : '/company/skills'" :back-name="route.query.check ? 'Choose something else' : 'Back to the skills'" />
    <ImportCheck v-if="route.query.check" class="min-h-0 flex-1" /><ImportChoose v-else class="min-h-0 flex-1" />
  </main>
</template>
