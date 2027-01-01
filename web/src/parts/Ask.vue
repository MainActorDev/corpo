<script setup lang="ts">
import type { Problem } from '../state/api'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import Failed from './Failed.vue'

/** One question before something happens. The way back comes first, so it has the focus. */
const open = defineModel<boolean>('open', { required: true })
defineProps<{ title: string, says: string, yes: string, no?: string, harm?: boolean, busy?: boolean, problem?: Problem | null, failed?: string }>()
const emit = defineEmits<{ yes: [], closed: [event: Event] }>()
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md" @close-auto-focus="e => emit('closed', e)">
      <DialogHeader><DialogTitle class="[overflow-wrap:anywhere] max-md:pr-8">{{ title }}</DialogTitle><DialogDescription>{{ says }}</DialogDescription></DialogHeader>
      <slot />
      <Failed :problem="problem ?? null" :busy="busy" :what="failed" @again="emit('yes')" />
      <DialogFooter><DialogClose as-child><Button variant="outline">{{ no ?? 'Cancel' }}</Button></DialogClose><Button :variant="harm ? 'destructive' : 'default'" :disabled="busy" @click="emit('yes')">{{ yes }}</Button></DialogFooter>
    </DialogContent>
  </Dialog>
</template>
