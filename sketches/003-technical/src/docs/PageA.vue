<script setup lang="ts">
import LogoMark from './LogoMark.vue'

// The Designer's direction A. Its colours belong to the drawn page, not to this app.
const spans = [
  ['Plan the week', 0, 18, '#0f172a'], ['Read 14 tickets', 16, 26, '#64748b'], ['Search the docs', 30, 16, '#64748b'],
  ['Draft the answers', 44, 34, '#15803d'], ['Send to customers', 78, 12, '#d97706'],
] as const
const runs = [['Weekly report', 'Done', '#15803d'], ['Support replies', 'Asks you', '#d97706'], ['Price check', 'Running', '#0f172a'], ['Clean the inbox', 'Done', '#15803d'], ['Release notes', 'Done', '#15803d'], ['Read new leads', 'Stopped', '#64748b']]
const steps = [['Give a task', 'Say what you need in plain words.'], ['Watch the work', 'Each step shows up while it happens.'], ['Approve what matters', 'Risky steps wait for your answer.']]
</script>

<template>
  <div class="w-[1200px] bg-[#ffffff] text-[#0f172a]">
    <div class="flex h-20 items-center gap-10 px-16 text-[15px] text-[#475569]">
      <span class="mr-auto flex items-center gap-2.5 font-semibold text-[#0f172a] text-xl"><LogoMark small class="size-6" />Steward</span>
      <span>How it works</span><span>Security</span><span>Docs</span><span class="rounded-lg bg-[#0f172a] px-5 py-2.5 font-medium text-[#ffffff]">Try it</span>
    </div>
    <div class="flex items-end justify-between gap-12 px-16 pt-10 pb-12">
      <h1 class="max-w-[720px] font-semibold text-[68px] leading-[1.02] tracking-[-0.04em]">See what your agents do. Stop them when you need to.</h1>
      <div class="w-[300px] pb-2">
        <p class="text-[#475569] text-lg leading-snug">One console for every agent, on your own server.</p>
        <span class="mt-5 inline-block rounded-lg bg-[#15803d] px-6 py-3.5 font-medium text-[#ffffff] text-lg">Try Steward</span>
      </div>
    </div>
    <div class="mx-16 rounded-2xl bg-[#dcebe0] px-12 pt-12">
      <div class="flex h-[520px] overflow-hidden rounded-t-xl bg-[#ffffff] shadow-2xl ring-1 ring-[#0f172a]/10">
        <div class="w-[250px] border-[#e2e8f0] border-r bg-[#f8fafc] p-5">
          <p class="mb-4 font-semibold">Runs</p>
          <div v-for="([n, s, c], i) in runs" :key="n" :class="['mb-1 flex items-center rounded-md px-3 py-2.5 text-sm', i === 1 && 'bg-[#ffffff] font-medium shadow-sm ring-1 ring-[#e2e8f0]']"><span class="flex-1">{{ n }}</span><span class="text-xs" :style="{ color: c }">{{ s }}</span></div>
        </div>
        <div class="flex-1 p-7">
          <div class="flex items-center"><p class="flex-1 font-semibold text-2xl tracking-tight">Support replies</p><span class="rounded-md px-4 py-2 font-medium text-sm ring-1 ring-[#cbd5e1]">Stop</span></div>
          <div class="mt-6 space-y-3">
            <div v-for="[n, from, len, c] in spans" :key="n" class="flex items-center text-sm"><span class="w-40 text-[#475569]">{{ n }}</span><span class="relative h-7 flex-1 bg-[#f1f5f9]"><span class="absolute inset-y-0 rounded" :style="{ left: `${from}%`, width: `${len}%`, background: c }" /></span></div>
          </div>
          <div class="mt-7 flex items-center gap-4 rounded-xl p-5 shadow-lg ring-1 ring-[#d97706]/50">
            <div class="flex-1"><p class="font-semibold text-lg">Send 9 replies to customers?</p><p class="mt-0.5 text-[#64748b] text-sm">2 of them promise a refund</p></div>
            <span class="rounded-md px-4 py-2.5 font-medium text-sm ring-1 ring-[#cbd5e1]">Read them</span><span class="rounded-md bg-[#15803d] px-4 py-2.5 font-medium text-[#ffffff] text-sm">Send</span>
          </div>
        </div>
      </div>
    </div>
    <div class="grid grid-cols-3 gap-12 px-16 py-24">
      <div v-for="([t, d], i) in steps" :key="t"><p class="font-semibold text-[#15803d] text-5xl tracking-tight">{{ i + 1 }}</p><p class="mt-5 font-semibold text-2xl tracking-tight">{{ t }}</p><p class="mt-2 text-[#475569] text-lg leading-snug">{{ d }}</p></div>
    </div>
    <div class="flex items-center gap-16 bg-[#0f172a] px-16 py-24 text-[#ffffff]">
      <p class="flex-1 font-semibold text-[52px] leading-[1.05] tracking-[-0.03em]">Your server. Your keys. Your last word.</p>
      <ul class="w-[420px] divide-y divide-[#334155] text-xl"><li class="py-4">Every action is written down</li><li class="py-4">Limits on time and money</li><li class="py-4">Starts again after a crash</li></ul>
    </div>
    <div class="flex items-center justify-between px-16 py-20"><p class="font-semibold text-4xl tracking-tight">Try Steward first</p><span class="flex gap-3 text-lg"><span class="w-80 rounded-lg px-5 py-3.5 text-[#94a3b8] ring-1 ring-[#cbd5e1]">you@company.com</span><span class="rounded-lg bg-[#15803d] px-6 py-3.5 font-medium text-[#ffffff]">Join</span></span></div>
  </div>
</template>
