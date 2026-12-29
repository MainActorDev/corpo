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
import TextFile from '../parts/TextFile.vue'
import Tick from '../parts/Tick.vue'
import RoleMark from '../parts/RoleMark.vue'
import KeyTest from '../parts/KeyTest.vue'
import Segments from '../parts/Segments.vue'
import { agents, company, createProject, depts, server, ui } from '../state'

const route = useRoute()
const router = useRouter()
const step = computed(() => Math.min(4, Math.max(1, Number(route.query.step) || 1)))
const name = ref(step.value > 1 ? company.value : '')
const provider = ref<'Z.ai' | 'OpenAI' | 'Own server'>('Z.ai')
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
/** The company file as it is written, line by line, from the answers so far. */
const file = computed(() => {
  const out = [`name: ${name.value.trim() || '...'}`, `server: ${server}`]
  if (step.value > 1)
    out.push('', '# AI model', `provider: ${provider.value}`, `model: ${{ 'Z.ai': 'glm-5.4', 'OpenAI': 'gpt-5-mini', 'Own server': 'the one it runs' }[provider.value]}`, `connection: ${works.value ? 'tested' : 'not tested yet'}`)
  if (step.value > 2)
    out.push('', '# Agents', ...(who.value.length ? who.value.map(a => `- ${agents[a]!.name.toLowerCase().replace(/ /g, '-')}`) : ['- ...']), 'limit: 15 min a task')
  if (step.value > 3)
    out.push('', '# First project', `goal: ${goal.value.trim() || '...'}`)
  return out.join('\n')
})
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
    <div ref="form" class="flex flex-1 flex-col px-5 pt-5 pb-5 md:w-[30rem] md:flex-none md:border-r md:px-8 md:pt-6 lg:w-[36rem] lg:px-14" data-name="Step">
      <div class="flex items-center gap-2.5"><span class="flex size-8 items-center justify-center rounded-md bg-foreground text-background"><LogoMark small class="size-5" /></span><p class="flex-1 text-[13px]">Set up your company</p><p class="data text-muted-foreground">Step {{ step }} of 4</p></div>
      <ol class="mt-4 grid grid-cols-4 gap-1.5" aria-hidden="true"><li v-for="n in 4" :key="n" :class="['h-0.5', n <= step ? 'bg-foreground' : 'bg-border']" /></ol>

      <form :class="['w-full py-8', step === 2 ? 'mt-auto pb-4' : 'my-auto']" novalidate @submit.prevent="next">
        <Button v-if="step > 1" type="button" variant="ghost" size="icon-sm" class="-ml-2 mb-2" aria-label="Back" @click="go(step - 1)"><ArrowLeftIcon /></Button>
        <h1 tabindex="-1" class="text-balance font-semibold text-xl tracking-tight outline-none">{{ titles[step - 1] }}</h1>

        <div v-if="step === 1" class="mt-5"><Label for="cname" class="text-[13px]">Company name</Label><Input id="cname" v-model="name" autofocus autocomplete="organization" class="mt-1.5 h-10 max-md:h-11 max-md:text-base" placeholder="For example, Steward Labs" /></div>

        <div v-else-if="step === 2" class="mt-1">
          <p class="text-[13px] text-muted-foreground">Your agents think with it. You can add more later.</p>
          <Segments v-model="provider" label="Provider" class="mt-4" :options="[['Z.ai', 'Z.ai'], ['OpenAI', 'OpenAI'], ['Own server', 'Own server']]" />
        </div>
        <div v-else-if="step === 3" class="mt-1">
          <p class="text-[13px] text-muted-foreground">Each department starts with one agent.</p>
          <ul class="mt-4 divide-y divide-border/60 overflow-hidden rounded-md border">
            <li v-for="d in depts" :key="d"><button type="button" role="checkbox" :aria-checked="picked.includes(d)" :data-setup-dept="d" class="flex min-h-12 w-full items-center gap-3 px-3 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" @click="flip(d)"><Tick :on="picked.includes(d)" /><RoleMark :agent="first[d]" class="size-7" /><span class="w-36 shrink-0"><span class="block font-medium">{{ d }}</span><span class="block text-muted-foreground text-xs">{{ agents[first[d]]!.name }}</span></span><span class="line-clamp-2 flex-1 text-muted-foreground text-xs leading-4 max-sm:hidden">{{ agents[first[d]]!.line }}</span></button></li>
          </ul>
        </div>
        <div v-else class="mt-1">
          <p class="text-[13px] text-muted-foreground">Say what should be done at the end.</p>
          <Textarea v-model="goal" class="mt-4 min-h-24 text-sm max-md:text-base" placeholder="For example, a page that explains our product" aria-label="Goal" />
          <div class="mt-2.5 flex flex-wrap gap-1.5"><Suggestion v-for="i in ideas" :key="i" :suggestion="i" @click="goal = i" /></div>
        </div>

        <!-- The key has its own form, so it sits outside the step's fields -->
        <div v-if="step !== 2" class="mt-6 flex items-center gap-3"><Button type="submit" size="lg" :data-go="['setup-model', '', 'setup-project', 'project-empty'][step - 1]" :disabled="!ready">{{ step === 4 ? 'Open the company' : 'Continue' }}</Button><p v-if="!ready" class="text-[13px] text-muted-foreground">{{ why[step - 1] }}</p></div>
      </form>
      <div v-if="step === 2" class="mb-auto pb-8"><KeyTest :key="provider" :provider="provider" @works="works = true" /><div class="mt-5 flex items-center gap-3"><Button size="lg" data-go="setup-agents" :disabled="!works" @click="next">Continue</Button><p v-if="!works" class="text-[13px] text-muted-foreground">{{ why[1] }}</p></div></div>
      <p class="data truncate text-muted-foreground">{{ server }}</p>
    </div>

    <!-- What the answers turn into -->
    <div class="flex flex-1 items-center justify-center bg-inset px-10 max-md:hidden" data-name="Your company">
      <div class="w-full max-w-lg">
        <h2 class="truncate font-semibold text-xl tracking-tight">{{ name || 'Your company' }}</h2>
        <p class="mt-0.5 pb-4 text-[13px] text-muted-foreground">Your answers are kept in one file on your server. You can change all of them later in Settings.</p>
        <TextFile path="company.yaml" :text="file" />
        <ol class="mt-4 grid grid-cols-4 gap-3"><li v-for="(t, i) in titles" :key="t" :class="['flex gap-2 text-xs leading-4', i + 1 === step ? 'text-foreground' : 'text-muted-foreground']"><CheckIcon v-if="i + 1 < step" class="size-3.5 shrink-0 text-ok" /><span v-else class="data shrink-0 leading-4!">{{ i + 1 }}</span>{{ t }}</li></ol>
      </div>
    </div>
  </main>
</template>
