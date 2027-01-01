<script setup lang="ts">
import PluginView from '@web/views/PluginView.vue'
import FolderPlugin from './FolderPlugin.vue'

/** The plugins in the code keep their page. Those from the folder have one of their own. */
defineProps<{ id: string }>()
</script>

<template><FolderPlugin v-if="id === 'morning-brief'" :id="id" /><PluginView v-else :id="id" /></template>
