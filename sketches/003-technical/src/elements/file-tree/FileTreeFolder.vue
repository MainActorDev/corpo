<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import {
  ChevronRightIcon,
  FolderIcon,
  FolderOpenIcon,
} from '@lucide/vue'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@repo/shadcn-vue/components/ui/collapsible'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed, provide } from 'vue'
import { FileTreeFolderKey, useFileTreeContext } from './context'
import FileTreeIcon from './FileTreeIcon.vue'
import FileTreeName from './FileTreeName.vue'

interface Props extends /* @vue-ignore */ HTMLAttributes {
  path: string
  name: string
  class?: HTMLAttributes['class']
}

const props = defineProps<Props>()

const { expandedPaths, togglePath, selectedPath, onSelect } = useFileTreeContext()

const isExpanded = computed(() => expandedPaths.value.has(props.path))
const isSelected = computed(() => selectedPath.value === props.path)

provide(FileTreeFolderKey, {
  path: props.path,
  name: props.name,
  isExpanded: isExpanded.value,
})
</script>

<template>
  <Collapsible :open="isExpanded" @update:open="() => togglePath(props.path)">
    <div
      :class="cn('', props.class)"
      role="treeitem"
      tabindex="0"
      v-bind="$attrs"
    >
      <CollapsibleTrigger as-child>
        <button
          :class="
            cn(
              'flex w-full items-center min-h-7 gap-1.5 rounded px-1.5 max-md:min-h-11 text-left transition-colors hover:bg-muted/50',
              isSelected && 'bg-muted',
            )
          "
          type="button"
          @click="() => onSelect(props.path)"
        >
          <ChevronRightIcon
            :class="
              cn(
                'size-3.5 shrink-0 text-muted-foreground transition-transform',
                isExpanded && 'rotate-90',
              )
            "
          />
          <FileTreeIcon>
            <FolderOpenIcon v-if="isExpanded" class="size-3.5 text-muted-foreground" />
            <FolderIcon v-else class="size-3.5 text-muted-foreground" />
          </FileTreeIcon>
          <FileTreeName>{{ props.name }}</FileTreeName>
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div class="ml-3 border-l pl-1.5">
          <slot />
        </div>
      </CollapsibleContent>
    </div>
  </Collapsible>
</template>
