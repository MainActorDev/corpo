<script setup lang="ts">
import type { AgentId } from './story'
import { Avatar, AvatarFallback } from '@repo/shadcn-vue/components/ui/avatar'
import { agents } from './story'

const props = defineProps<{ agent: AgentId, class?: string }>()
</script>

<template>
  <Avatar :class="props.class" aria-hidden="true">
    <AvatarFallback :class="`text-[0.6875rem] font-semibold ${agents[agent].tint}`">
      {{ agents[agent].initials }}
    </AvatarFallback>
  </Avatar>
</template>
