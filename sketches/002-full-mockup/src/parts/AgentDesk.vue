<script setup lang="ts">
import type { AgentId } from '../state'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { agentNow, directions, docs, threadList, threads } from '../state'
import LiveWork from './LiveWork.vue'
import Preview from './Preview.vue'

/** What an agent has in front of it: work being made, a question, or its last result. */
const props = defineProps<{ agent: AgentId, large?: boolean }>()
const router = useRouter()
const now = computed(() => agentNow(props.agent))
const last = computed(() => threadList.value.find(t => t.agent === props.agent && t.status === 'done' && t.result))
const thread = computed(() => now.value.thread && threads[now.value.thread])
const path = computed(() => thread.value ? `/projects/landing/${thread.value.id}` : last.value ? `/projects/landing/${last.value.id}?doc=${last.value.result}` : '')
</script>

<template>
  <button v-if="thread && thread.status === 'working'" type="button" :data-to="path" :aria-label="`Open ${thread.title}`" :class="['block w-full overflow-hidden rounded-lg bg-card text-left shadow-sm outline-none ring-1 ring-border transition-shadow hover:shadow-lg focus-visible:ring-[3px] focus-visible:ring-ring', large ? 'h-80' : 'h-40']" @click="router.push(path)"><LiveWork :thread="thread" class="h-full" /></button>
  <div v-else-if="thread && thread.status === 'needs'" :class="['grid grid-cols-2 gap-1.5', !large && 'md:max-lg:grid-cols-1']"><Preview v-for="(d, k) in directions" :key="d.doc" :doc="d.doc" :data-to="'/projects/landing/decide'" :class="large ? 'aspect-[4/3]' : ['aspect-auto h-40', k === 'B' && 'md:max-lg:hidden']" @open="router.push('/projects/landing/decide')" /></div>
  <Preview v-else-if="thread && thread.status === 'stopped' && thread.result" :doc="thread.result" :data-to="path" :class="large ? '' : 'aspect-auto h-40'" @open="router.push(path)" />
  <Preview v-else-if="last" :doc="last.result!" :data-to="path" :class="[large ? '' : 'aspect-auto h-40', thread && 'opacity-60']" :aria-label="`Open ${docs[last.result!].title}`" @open="router.push(path)" />
  <p v-else class="flex h-40 items-center justify-center rounded-lg bg-muted px-4 text-center text-muted-foreground text-sm">No work yet. Name it with @ in a project chat.</p>
</template>
