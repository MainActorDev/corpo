<script setup lang="ts">
import type { Slot } from '../state'
import HomeFrame from '../parts/HomeFrame.vue'
import FrontBrief from './FrontBrief.vue'
import { ref } from 'vue'

/** Design A: the whole brief stands on Home and is read there. */
const frame = ref<InstanceType<typeof HomeFrame> | null>(null)
</script>

<template><HomeFrame ref="frame"><template #default="{ slots }: { slots: Slot[] }"><FrontBrief :slots="slots" @moved="frame?.top()" /></template></HomeFrame></template>
