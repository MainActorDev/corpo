<script setup lang="ts">
import type { AgentId, Dept } from '../state'
import { ArrowLeftIcon, CheckIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LogoMark from '../docs/LogoMark.vue'
import { Suggestion } from '../elements/suggestion'
import AgentPortrait from '../parts/AgentPortrait.vue'
import KeyTest from '../parts/KeyTest.vue'
import { colourOf } from '../parts/looks'
import Segments from '../parts/Segments.vue'
import { agents, company, createProject, depts, server, ui } from '../state'

const route = useRoute()
const router = useRouter()
const step = computed(() => Math.min(4, Math.max(1, Number(route.query.step) || 1)))
const name = ref(step.value > 1 ? company.value : '')
const provider = ref<'Anthropic' | 'OpenAI' | 'Own server'>('Anthropic')
const works = ref(step.value > 2)
const first: Record<Dept, AgentId> = { Research: 'researcher', Product: 'pm', Design: 'designer', Engineering: 'engineer', Marketing: 'writer' }
const picked = ref<Dept[]>(step.value > 2 ? ['Research', 'Product', 'Design'] : [])
const goal = ref('')
const ideas = ['Build a landing page', 'Find out what customers ask', 'Plan the next month']
const titles = ['Name your company', 'Connect an AI model', 'Choose your first agents', 'Start a first project']
const ready = computed(() => [name.value.trim(), works.value, picked.value.length, goal.value.trim()][step.value - 1])
const why = ['Give it a name first', 'Test the connection first', 'Choose at least one', 'Write a goal first']
const form = ref<HTMLElement | null>(null)
const who = computed(() => depts.filter(d => picked.value.includes(d)).map(d => first[d]))
watch(step, () => nextTick(() => form.value?.querySelector('h1')?.focus()))
watch(provider, () => works.value = false)

const go = (n: number) => router.push(`/setup?step=${n}`)
/** The whole team stands there first. From step 3 on, only who you choose. */
const shown = (d: Dept) => step.value < 3 || picked.value.includes(d)
const flip = (d: Dept) => picked.value = picked.value.includes(d) ? picked.value.filter(x => x !== d) : [...picked.value, d]
function next() {
  if (!ready.value)
    return
  if (step.value === 1)
    company.value = name.value.trim()
  if (step.value < 4)
    return void go(step.value + 1)
  ui.signedIn = true
  router.push(`/projects/${createProject(goal.value.trim().split(/\s+/).slice(0, 5).join(' '), goal.value.trim(), who.value, 15)}`)
}
</script>

<template>
  <main class="flex h-dvh flex-col overflow-y-auto md:flex-row" data-name="First-time setup">
    <div ref="form" class="flex flex-1 flex-col px-6 pt-6 pb-6 md:w-[31rem] md:flex-none md:px-12 md:pt-10 lg:w-[37rem] lg:px-20" data-name="Step">
      <div class="flex items-center gap-3"><span class="flex size-9 items-center justify-center rounded-lg bg-foreground text-background"><LogoMark small class="size-5" /></span><p class="flex-1 text-muted-foreground text-sm tabular-nums">Step {{ step }} of 4</p><div class="flex gap-1.5" aria-hidden="true"><span v-for="n in 4" :key="n" :class="['h-1.5 w-8 rounded-full', n <= step ? 'bg-foreground' : 'bg-border']" /></div></div>

      <form :class="['w-full py-8', step === 2 ? 'mt-auto' : 'my-auto']" novalidate @submit.prevent="next">
        <Button v-if="step > 1" type="button" variant="ghost" size="icon-sm" class="-ml-2 mb-3" aria-label="Back" @click="go(step - 1)"><ArrowLeftIcon /></Button>
        <h1 tabindex="-1" class="text-balance font-semibold text-3xl tracking-tight outline-none">{{ titles[step - 1] }}</h1>

        <div v-if="step === 1" class="mt-7"><Label for="cname">Company name</Label><Input id="cname" v-model="name" autofocus autocomplete="organization" class="mt-2 h-12 text-lg md:text-lg" placeholder="For example, Steward Labs" /></div>

        <div v-else-if="step === 2" class="mt-3">
          <p class="text-muted-foreground">Your agents think with it. You can add more later.</p>
          <Segments v-model="provider" label="Provider" class="mt-6 w-full" :options="[['Anthropic', 'Anthropic'], ['OpenAI', 'OpenAI'], ['Own server', 'Own server']]" />
        </div>
        <div v-else-if="step === 3" class="mt-3">
          <p class="text-muted-foreground">Each department starts with one agent.</p>
          <ul class="mt-5 divide-y border-y">
            <li v-for="d in depts" :key="d"><button type="button" role="checkbox" :aria-checked="picked.includes(d)" :data-setup-dept="d" class="flex h-17 w-full items-center gap-4 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="flip(d)"><AgentPortrait :agent="first[d]" :class="['size-11 transition-opacity', !picked.includes(d) && 'opacity-40']" /><span class="flex-1"><span class="block font-medium">{{ d }}</span><span class="block text-muted-foreground text-sm">{{ agents[first[d]]!.name }}</span></span><span :class="['flex size-6 items-center justify-center rounded-md border', picked.includes(d) ? 'border-foreground bg-foreground text-background' : 'border-foreground/30']"><CheckIcon v-if="picked.includes(d)" class="size-4" :stroke-width="3" /></span></button></li>
          </ul>
        </div>
        <div v-else class="mt-3">
          <p class="text-muted-foreground">Say what should be done at the end.</p>
          <Textarea v-model="goal" class="mt-6 min-h-32 px-4 py-3 text-lg leading-relaxed md:text-lg" placeholder="For example, a page that explains our product" aria-label="Goal" />
          <div class="mt-3 flex flex-wrap gap-2"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" @click="goal = i" /></div>
        </div>

        <!-- The key has its own form, so it sits outside the step's fields -->
        <div v-if="step !== 2" class="mt-8 flex items-center gap-4"><Button type="submit" size="lg" class="h-11 min-w-32" :data-go="['setup-model', '', 'setup-project', 'project-empty'][step - 1]" :disabled="!ready">{{ step === 4 ? 'Open the company' : 'Continue' }}</Button><p v-if="!ready" class="text-muted-foreground text-sm">{{ why[step - 1] }}</p></div>
      </form>
      <div v-if="step === 2" class="mb-auto pb-8"><KeyTest :key="provider" :provider="provider" @works="works = true" /><div class="mt-6 flex items-center gap-4"><Button size="lg" class="h-11 min-w-32" data-go="setup-agents" :disabled="!works" @click="next">Continue</Button><p v-if="!works" class="text-muted-foreground text-sm">{{ why[1] }}</p></div></div>
      <p class="truncate text-muted-foreground text-sm">{{ server }}</p>
    </div>

    <!-- The company as it grows -->
    <div class="relative flex min-h-56 flex-1 flex-col overflow-hidden bg-muted max-md:order-first max-md:min-h-0 max-md:flex-none" aria-hidden="true" data-name="Your company">
      <div class="p-10 max-md:p-6 max-md:pb-3 lg:p-14">
        <p class="text-balance break-words font-semibold text-6xl leading-none tracking-tight max-lg:text-4xl max-md:text-2xl">{{ name || 'Your company' }}</p>
        <p class="mt-4 text-lg text-muted-foreground max-md:mt-1.5 max-md:text-sm">{{ works ? `Thinks with ${provider}` : 'On your own server' }}</p>
        <p v-if="step === 4 && goal" class="mt-8 max-w-md rounded-2xl rounded-tl-md bg-background px-5 py-4 text-lg shadow-md max-md:hidden">{{ goal }}</p>
      </div>
      <div class="mt-auto flex h-[46%] items-end max-md:h-24">
        <div v-for="(d, i) in depts" :key="d" :class="['relative flex-1 overflow-hidden transition-[height,background-color] duration-500', ['h-[70%]', 'h-[85%]', 'h-full', 'h-[78%]', 'h-[92%]'][i], !shown(d) && 'bg-foreground/10']" :style="shown(d) ? { background: colourOf(first[d]) } : undefined"><AgentPortrait :agent="first[d]" bust :class="`-translate-x-1/2 absolute bottom-0 left-1/2 h-[88%] w-auto max-w-none transition-opacity duration-500 ${shown(d) ? '' : 'opacity-30'}`" /></div>
      </div>
    </div>
  </main>
</template>
