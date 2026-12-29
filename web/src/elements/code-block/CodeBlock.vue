<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { Language } from './utils'
import CodeBlockContainer from './CodeBlockContainer.vue'
import CodeBlockContent from './CodeBlockContent.vue'

const props = defineProps<{ code: string, language: Language, class?: HTMLAttributes['class'], contentClass?: string }>()
</script>

<template>
  <CodeBlockContainer :class="props.class" :language="props.language">
    <slot />
    <CodeBlockContent :code="props.code" :language="props.language" :class="props.contentClass" />
  </CodeBlockContainer>
</template>
