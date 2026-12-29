<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import type { Language, Row } from './utils'
import { computed, provide } from 'vue'
import CodeBlockContainer from './CodeBlockContainer.vue'
import CodeBlockContent from './CodeBlockContent.vue'
import { CodeBlockKey } from './context'

/** `rows` draws a diff in place of the plain code. */
const props = withDefaults(defineProps<{ code: string, language: Language, rows?: Row[], showLineNumbers?: boolean, class?: HTMLAttributes['class'], contentClass?: string }>(), { showLineNumbers: true })

provide(CodeBlockKey, { code: computed(() => props.code) })
</script>

<template>
  <CodeBlockContainer :class="props.class" :language="props.language">
    <slot />
    <CodeBlockContent :code="props.code" :language="props.language" :rows="props.rows" :show-line-numbers="props.showLineNumbers" :class="props.contentClass" />
  </CodeBlockContainer>
</template>
