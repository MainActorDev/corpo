<script setup lang="ts">
import LogoMark from './LogoMark.vue'

// The Designer's direction B. Its colours belong to the drawn page, not to this app.
const hours = [
  ['23:00', 'You write one sentence', '#1b2140', '#e8e6f5', 130], ['00:00', 'Research starts', '#262b57', '#e8e6f5', 205], ['01:30', 'Three tools compared', '#3a3870', '#efeaf7', 280],
  ['03:00', 'The brief is written', '#5b4a86', '#f6eefa', 345], ['04:30', 'A limit is reached. It waits', '#8a5f92', '#fff3f7', 405], ['05:30', 'Two designs drawn', '#c07a86', '#2a1420', 455],
  ['06:30', 'Everything checked', '#e59f78', '#33190c', 500], ['07:00', 'One question for you', '#f8cf8e', '#33220a', 545],
] as const
</script>

<template>
  <div class="w-[1200px] bg-[#12152b] text-[#f4f0e6]">
    <div class="flex h-20 items-center gap-10 px-16 text-[#a9a8c4] text-[15px]">
      <span class="mr-auto flex items-center gap-2.5 font-semibold text-[#f4f0e6] text-xl"><LogoMark small class="size-6" />Steward</span>
      <span>The story</span><span>Docs</span><span class="rounded-full px-5 py-2.5 font-medium text-[#f4f0e6] ring-1 ring-[#f4f0e6]/40">Try it</span>
    </div>
    <div class="relative px-16 pt-8">
      <span class="absolute top-6 right-20 size-28 rounded-full bg-[#f4f0e6]" /><span class="absolute top-0 right-14 size-28 rounded-full bg-[#12152b]" />
      <h1 class="font-semibold text-[104px] leading-[0.95] tracking-[-0.03em]">It ran all night.<br>You slept.</h1>
    </div>
    <div class="mt-2 flex h-[560px] items-end">
      <div v-for="[t, e, bg, fg, h] in hours" :key="t" class="flex-1 p-4" :style="{ background: bg, color: fg, height: `${h}px` }"><p class="font-semibold text-2xl tabular-nums">{{ t }}</p><p class="mt-1.5 text-[17px] leading-tight">{{ e }}</p></div>
    </div>
    <div class="bg-[#f8cf8e] px-16 py-24 text-[#33220a]">
      <p class="max-w-[900px] font-medium text-[64px] leading-[1.02] tracking-[-0.02em]">At seven, there was one question waiting. Not forty emails.</p>
      <div class="mt-12 flex items-center gap-6 rounded-2xl bg-[#fffaf0] p-8 shadow-xl"><p class="flex-1 font-medium text-4xl">Which design should we finish?</p><span class="rounded-full px-7 py-3.5 font-medium text-lg ring-1 ring-[#33220a]/30">The first</span><span class="rounded-full bg-[#33220a] px-7 py-3.5 font-medium text-[#fffaf0] text-lg">The second</span></div>
    </div>
    <div class="grid grid-cols-2 bg-[#fffaf0] text-[#33220a]">
      <div class="px-16 py-24"><p class="font-medium text-5xl leading-tight">It asks before it does anything you would regret.</p><p class="mt-6 text-[#6b5433] text-xl leading-relaxed">Every step is written down, on your own server. Limits stop the work before it costs too much.</p></div>
      <div class="flex flex-col justify-end gap-3 bg-[#e59f78] p-16"><span v-for="[t, w] in [['Asked', '55%'], ['Approved', '75%'], ['Written down', '100%']]" :key="t" class="rounded-r-full bg-[#fffaf0] px-6 py-4 font-medium text-xl" :style="{ width: w }">{{ t }}</span></div>
    </div>
    <div class="px-16 py-24 text-center"><p class="font-medium text-7xl">Sleep on it.</p><span class="mt-10 inline-block rounded-full bg-[#f8cf8e] px-9 py-4 font-medium text-[#33220a] text-xl">Try Steward tonight</span></div>
  </div>
</template>
