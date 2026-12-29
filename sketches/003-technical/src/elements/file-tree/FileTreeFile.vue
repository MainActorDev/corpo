<script setup lang="ts">
import type { HTMLAttributes, VNode } from 'vue'
import { FileIcon } from '@lucide/vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed, provide } from 'vue'
import { FileTreeFileKey, useFileTreeContext } from './context'
import FileTreeIcon from './FileTreeIcon.vue'
import FileTreeName from './FileTreeName.vue'

interface Props extends /* @vue-ignore */ HTMLAttributes {
  path: string
  name: string
  icon?: VNode
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()

const { selectedPath, onSelect } = useFileTreeContext()

const isSelected = computed(() => selectedPath.value === props.path)

provide(FileTreeFileKey, {
  path: props.path,
  name: props.name,
})
</script>

<template>
  <div
    :class="
      cn(
        'flex cursor-pointer items-center min-h-7 gap-1.5 rounded px-1.5 max-md:min-h-11 transition-colors hover:bg-muted/50',
        isSelected && 'bg-muted',
        props.class,
      )
    "
    role="treeitem"
    tabindex="0"
    v-bind="$attrs"
    @click="() => onSelect(props.path)"
    @keydown.enter="() => onSelect(props.path)"
    @keydown.space="() => onSelect(props.path)"
  >
    <slot>
      <span class="size-3.5" /> <!-- Spacer for alignment -->
      <FileTreeIcon>
        <component :is="props.icon" v-if="props.icon" />
        <FileIcon v-else class="size-3.5 text-muted-foreground" />
      </FileTreeIcon>
      <FileTreeName>{{ props.name }}</FileTreeName>
    </slot>
  </div>
</template>
