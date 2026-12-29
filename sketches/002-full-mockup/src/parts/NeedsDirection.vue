<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useRouter } from 'vue-router'
import { frozen } from '../size'
import { directions, question, threads } from '../state'
import AgentPortrait from './AgentPortrait.vue'
import Preview from './Preview.vue'

/** The design question as it stands on Home: two big pictures and one way in. */
const router = useRouter()
const open = (view?: string) => router.push({ path: '/projects/landing/decide', query: view ? { view } : {} })
</script>

<template>
  <article data-need="design">
    <div class="flex items-center gap-3">
      <AgentPortrait agent="designer" class="size-11" />
      <h2 class="flex-1 text-balance font-semibold text-xl leading-tight tracking-tight">{{ question(threads.design) }}</h2>
      <Button class="max-sm:hidden" data-to="/projects/landing/decide" @click="open()">Compare and pick</Button>
    </div>
    <!-- On a phone these two swipe. The design file shows them next to each other, so that nothing is hidden. -->
    <div data-swipe :class="frozen.on ? 'mt-4 grid grid-cols-2 gap-5 max-sm:gap-3' : 'mt-4 grid grid-cols-2 gap-5 max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 max-sm:gap-3 max-sm:overflow-x-auto max-sm:p-1 max-sm:px-4 max-sm:[scrollbar-width:none]'">
      <figure v-for="(d, key) in directions" :key="key" :class="!frozen.on && 'max-sm:w-[82%] max-sm:shrink-0 max-sm:snap-start'">
        <Preview :doc="d.doc" class="aspect-[4/3]" data-to="/projects/landing/decide" @open="open(key)" />
        <figcaption class="mt-2 text-sm"><span class="font-semibold">{{ key }}</span><span class="ml-2 text-muted-foreground">{{ d.name }}</span></figcaption>
      </figure>
    </div>
    <Button class="mt-4 w-full sm:hidden" data-to="/projects/landing/decide" @click="open()">Compare and pick</Button>
  </article>
</template>
