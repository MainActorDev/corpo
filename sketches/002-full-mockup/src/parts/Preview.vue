<script setup lang="ts">
import type { DocId } from '../state'
import type { HTMLAttributes } from 'vue'
import { cn } from '@repo/shadcn-vue/lib/utils'
import { computed } from 'vue'
import DocBody from '../docs/DocBody.vue'
import { docs } from '../state'
import ScaledPage from './ScaledPage.vue'

/** A real result, cropped at the bottom. The whole picture opens it. `flat` is a picture inside another button. */
const props = defineProps<{ doc: DocId, class?: HTMLAttributes['class'], zoom?: number, flat?: boolean }>()
const emit = defineEmits<{ open: [] }>()
const isPage = computed(() => props.doc.startsWith('direction'))
/** Charts and drawings fill the frame. Written pages lie on it as paper. */
const fills = computed(() => props.doc === 'speed' || props.doc === 'logo')
</script>

<template>
  <component
    :is="flat ? 'span' : 'button'" :type="flat ? undefined : 'button'" :aria-label="flat ? undefined : `Open ${docs[doc].title}`" :data-doc="doc"
    :class="cn('group/preview relative block aspect-[16/10] w-full overflow-hidden rounded-lg bg-muted text-left outline-none ring-1 ring-border', !flat && 'transition-shadow hover:shadow-lg focus-visible:ring-[3px] focus-visible:ring-ring', props.class)"
    @click="!flat && emit('open')"
  >
    <span class="pointer-events-none absolute inset-0 block" inert aria-hidden="true">
      <ScaledPage v-if="isPage" :width="1200"><DocBody :doc="doc" /></ScaledPage>
      <span v-else-if="fills" :class="['block h-full bg-card', doc === 'speed' && 'dark']"><span class="flex h-full items-center bg-card"><ScaledPage :width="600"><DocBody :doc="doc" class="px-12 py-6" /></ScaledPage></span></span>
      <span v-else :class="['mx-[7%] mt-[5%] block overflow-hidden rounded-t-md bg-card shadow-md ring-1 ring-border', !flat && 'transition-transform duration-200 group-hover/preview:-translate-y-1']">
        <ScaledPage :width="zoom ?? 600"><DocBody :doc="doc" class="px-10 pt-9 pb-24" /></ScaledPage>
      </span>
    </span>
  </component>
</template>
