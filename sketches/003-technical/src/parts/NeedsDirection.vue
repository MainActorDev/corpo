<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useRouter } from 'vue-router'
import { frozen } from '../size'
import { agents, directions, paths, question, span, elapsedOf, threads } from '../state'
import RoleMark from './RoleMark.vue'
import Preview from './Preview.vue'
import RunId from './run/RunId.vue'

/** The design question as it stands on Home: two real pages and one way in. */
const router = useRouter()
const open = (view?: string) => router.push({ path: '/projects/landing/decide', query: view ? { view } : {} })
</script>

<template>
  <article class="p-4" data-need="design">
    <div class="flex items-center gap-3">
      <RoleMark agent="designer" class="size-8" />
      <div class="flex-1"><h3 class="text-balance font-semibold text-base leading-5">{{ question(threads.design) }}</h3><p class="data mt-0.5 flex flex-wrap items-center gap-x-3 text-muted-foreground"><span class="font-sans">{{ agents.designer!.name }}</span><RunId thread="design" /><span>{{ span(elapsedOf('design')) }}</span><span>asked {{ threads.design.time }}</span></p></div>
      <Button class="max-sm:hidden" data-to="/projects/landing/decide" @click="open()">Compare and pick</Button>
    </div>
    <!-- On a phone these two swipe. The design file shows them next to each other, so that nothing is hidden. -->
    <div data-swipe :class="frozen.on ? 'mt-3 grid grid-cols-2 gap-3' : 'mt-3 grid grid-cols-2 gap-3 max-sm:-mx-4 max-sm:flex max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none]'">
      <figure v-for="(d, key) in directions" :key="key" :class="['overflow-hidden rounded-md border', !frozen.on && 'max-sm:w-[82%] max-sm:shrink-0 max-sm:snap-start']">
        <Preview :doc="d.doc" class="aspect-[16/9] rounded-none ring-0" data-to="/projects/landing/decide" @open="open(key)" />
        <figcaption class="flex h-8 items-center gap-2 border-t bg-card px-3 text-[13px]"><span class="font-semibold">{{ key }}</span><span class="truncate">{{ d.name }}</span><span class="data ml-auto truncate text-muted-foreground max-xl:hidden">{{ paths[d.doc] }}</span></figcaption>
      </figure>
    </div>
    <Button class="mt-3 w-full sm:hidden" data-to="/projects/landing/decide" @click="open()">Compare and pick</Button>
  </article>
</template>
