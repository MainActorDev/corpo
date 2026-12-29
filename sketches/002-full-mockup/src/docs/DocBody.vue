<script setup lang="ts">
import type { DocId } from '../state'
import { CheckIcon, MinusIcon } from '@lucide/vue'
import { briefText, threads } from '../state'
import LogoMark from './LogoMark.vue'
import PageA from './PageA.vue'
import PageB from './PageB.vue'
import SignupForm from './SignupForm.vue'

/** Every result, drawn from the same tokens as the app. Width comes from the container. */
defineProps<{ doc: DocId, version?: number }>()

const tools: [string, string, boolean, boolean, boolean][] = [
  ['Steward', 'Runtime and console', true, true, true],
  ['Mastra', 'TypeScript framework', true, false, true],
  ['LangGraph', 'Graph library', true, false, true],
  ['Langfuse', 'Tracing', false, true, false],
]
const headlines = [
  'Agents that answer to you',
  'Your agents, on your server',
  'See what your agents do. Stop them when you need to.',
  'Good work, with a paper trail',
  'Let them work. Stay in charge.',
  'The night shift you can check',
  'Every step, written down',
  'A console for the work you hand off',
  'Give a task. Watch it happen.',
  'Less guessing about your agents',
]
const questions = [
  ['Can it do something I did not approve?', 'No. Risky steps wait for you.'],
  ['Where does my data go?', 'It stays on your own server.'],
  ['What happens after a crash?', 'Work goes on from the last saved step.'],
  ['Which models can I use?', 'Any provider you have a key for.'],
  ['How long does setup take?', 'One command, then a password.'],
  ['What does it cost?', 'It is free and open source.'],
]
const groups = [
  { name: 'Team leads', pain: 'Answer for what agents do, but cannot see it', size: 86, first: true },
  { name: 'Solo builders', pain: 'Run agents at night, read logs in the morning', size: 58 },
  { name: 'Platform teams', pain: 'Need one place to set limits', size: 41 },
]
const posts = [
  ['Opens with a short demo', 'The product runs before a word of pitch.', 'demo'],
  ['Leads with one number', 'A single result carries the headline.', 'number'],
  ['Names the problem first', 'The reader nods, then meets the tool.', 'words'],
  ['Shows the first five minutes', 'Setup is the story.', 'demo'],
  ['Ends on one clear request', 'Try it, and nothing else.', 'words'],
]
const sections = [
  ['Headline and form', 'h-16', 'top'],
  ['The console', 'h-28', 'shot'],
  ['How it works', 'h-16', 'three'],
  ['Why trust it', 'h-14', 'two'],
  ['Questions', 'h-14', 'lines'],
  ['Form again', 'h-12', 'form'],
]
const sectionsBefore = [...sections.slice(0, 4), ['Pricing', 'h-14', 'three'], ...sections.slice(4)]
</script>

<template>
  <PageA v-if="doc === 'direction-a'" />
  <PageB v-else-if="doc === 'direction-b'" />

  <article v-else class="@container bg-card text-card-foreground">
    <template v-if="doc === 'comparison'">
      <h3 class="text-balance font-semibold text-2xl leading-tight tracking-tight">Steward pairs a runtime with a console</h3>
      <table class="mt-6 w-full text-left text-sm">
        <thead class="text-muted-foreground text-xs">
          <tr class="border-b"><th class="py-2 font-medium">Tool</th><th class="px-1 py-2 text-center font-medium">Runs agents</th><th class="px-1 py-2 text-center font-medium">Shows the work</th><th v-if="version !== 1" class="px-1 py-2 text-center font-medium">Asks first</th></tr>
        </thead>
        <tbody>
          <tr v-for="[name, what, ...has] in tools" :key="name" :class="['border-b last:border-0', name === 'Steward' && 'bg-muted']">
            <th class="py-3 pl-2 font-medium">{{ name }}<span class="block font-normal text-muted-foreground text-xs">{{ what }}</span></th>
            <td v-for="(h, i) in version === 1 ? has.slice(0, 2) : has" :key="i" class="text-center">
              <CheckIcon v-if="h" class="mx-auto size-5" aria-label="Yes" /><MinusIcon v-else class="mx-auto size-4 text-muted-foreground/60" aria-label="No" />
            </td>
          </tr>
        </tbody>
      </table>
      <h4 class="mt-7 font-medium">For the page</h4>
      <ul class="mt-2 list-disc space-y-1 pl-5 text-muted-foreground text-sm"><li>Lead with control over what agents do.</li><li>Show the console near the top.</li></ul>
    </template>

    <template v-else-if="doc === 'brief'">
      <h3 class="font-semibold text-2xl tracking-tight">Page brief</h3>
      <section v-for="[h, t] in briefText" :key="h" class="mt-5"><h4 class="font-medium">{{ h }}</h4><p class="mt-1 text-muted-foreground leading-relaxed">{{ t }}</p></section>
    </template>

    <SignupForm v-else-if="doc === 'form'" />

    <template v-else-if="doc === 'headlines'">
      <ol class="space-y-1">
        <li v-for="(h, i) in headlines" :key="h" :class="['flex items-baseline gap-4 rounded-md px-3', i === 2 ? 'bg-foreground py-4 text-background' : 'py-1.5']">
          <span class="w-5 shrink-0 text-right text-sm tabular-nums opacity-60">{{ i + 1 }}</span>
          <span :class="i === 2 ? 'text-balance font-semibold text-2xl leading-tight tracking-tight' : 'text-muted-foreground'">{{ h }}</span>
        </li>
      </ol>
    </template>

    <template v-else-if="doc === 'speed'">
      <p class="flex items-baseline gap-3"><span class="font-semibold text-7xl tabular-nums tracking-tighter">4.8</span><span class="text-lg text-muted-foreground">seconds to load on a phone</span></p>
      <div class="mt-7 space-y-3 text-sm">
        <div v-for="[n, s, l, c] in [['Pictures', '3.1 s', 65, 'bg-foreground'], ['Scripts', '1.1 s', 23, 'bg-foreground/45'], ['Fonts', '0.4 s', 9, 'bg-foreground/25'], ['Page', '0.2 s', 4, 'bg-foreground/15']] as const" :key="n" class="flex items-center gap-3">
          <span class="w-16 text-muted-foreground">{{ n }}</span><span class="flex-1"><span :class="['block h-6 rounded-sm', c]" :style="{ width: `${l}%` }" /></span><span class="w-10 text-right tabular-nums">{{ s }}</span>
        </div>
      </div>
      <p class="mt-7 border-t pt-4 text-muted-foreground">Goal for the new page: <span class="font-medium text-foreground">1.5 seconds</span></p>
    </template>

    <template v-else-if="doc === 'faq'">
      <dl class="divide-y">
        <div v-for="([q, a], i) in questions" :key="q" class="py-4 first:pt-0"><dt :class="['font-semibold tracking-tight', i < 2 ? 'text-xl' : '']">{{ q }}</dt><dd class="mt-1 text-muted-foreground">{{ a }}</dd></div>
      </dl>
    </template>

    <template v-else-if="doc === 'audience'">
      <div class="space-y-6">
        <div v-for="g in groups" :key="g.name">
          <p :class="['font-semibold tracking-tight', g.first ? 'text-3xl' : 'text-lg text-muted-foreground']">{{ g.name }}</p>
          <p class="mt-1 text-muted-foreground">{{ g.pain }}</p>
          <span :class="['mt-3 block h-2 rounded-full', g.first ? 'bg-foreground' : 'bg-foreground/25']" :style="{ width: `${g.size}%` }" />
        </div>
      </div>
      <p class="mt-6 text-muted-foreground text-xs">Bar length: how often the problem came up in posts</p>
    </template>

    <template v-else-if="doc === 'logo'">
      <div class="grid grid-cols-[1.6fr_1fr] gap-4">
        <div class="row-span-2 flex aspect-square items-center justify-center rounded-lg bg-muted"><LogoMark class="size-3/5" /></div>
        <div class="flex items-center justify-center gap-5 rounded-lg bg-muted"><LogoMark class="size-12" /><LogoMark :small="version !== 1" class="size-6" /><LogoMark :small="version !== 1" class="size-4" /></div>
        <div class="flex items-center justify-center gap-5 rounded-lg bg-foreground text-background"><LogoMark class="size-12" /><LogoMark :small="version !== 1" class="size-6" /><LogoMark :small="version !== 1" class="size-4" /></div>
      </div>
      <p class="mt-4 text-muted-foreground text-sm">64, 48, 24 and 16 px. {{ version === 1 ? 'The same shape at every size.' : 'The heavier shape starts at 24.' }}</p>
    </template>

    <template v-else-if="doc === 'sections'">
      <ol class="space-y-2">
        <li v-for="([name, h, kind], i) in version === 1 ? sectionsBefore : sections" :key="name" class="flex items-center gap-4">
          <span :class="['flex flex-1 items-center justify-center gap-2 rounded-md bg-muted p-3', h]">
            <template v-if="kind === 'top'"><span class="h-3 w-1/2 rounded-full bg-foreground" /><span class="h-5 w-12 rounded bg-foreground/40" /></template>
            <span v-else-if="kind === 'shot'" class="flex h-full w-3/4 gap-1.5 rounded bg-foreground/80 p-2"><span class="w-1/4 rounded-sm bg-background/25" /><span class="flex flex-1 flex-col gap-1.5"><span class="h-2 w-2/3 rounded-sm bg-background/70" /><span class="flex-1 rounded-sm bg-background/25" /></span></span>
            <template v-else-if="kind === 'three'"><span v-for="n in 3" :key="n" class="h-full flex-1 rounded bg-foreground/20" /></template>
            <template v-else-if="kind === 'two'"><span class="h-full flex-1 rounded bg-foreground/20" /><span class="h-2 flex-1 rounded-full bg-foreground/40" /></template>
            <span v-else-if="kind === 'lines'" class="w-2/3 space-y-1.5"><span class="block h-1.5 rounded-full bg-foreground/40" /><span class="block h-1.5 rounded-full bg-foreground/25" /><span class="block h-1.5 w-2/3 rounded-full bg-foreground/25" /></span>
            <template v-else><span class="h-5 w-1/3 rounded ring-1 ring-foreground/30" /><span class="h-5 w-12 rounded bg-foreground/40" /></template>
          </span>
          <span class="w-36 text-sm"><span class="mr-2 text-muted-foreground tabular-nums">{{ i + 1 }}</span>{{ name }}</span>
        </li>
      </ol>
    </template>

    <template v-else-if="doc === 'examples'">
      <ol class="space-y-5">
        <li v-for="[title, why, look] in posts.slice(0, threads.examples.closing && threads.examples.items.some(i => i.kind === 'say' && i.text === threads.examples.closing) ? 5 : 3)" :key="title" class="flex gap-4">
          <span class="flex h-20 w-32 shrink-0 flex-col justify-center gap-1.5 rounded-md bg-muted p-3">
            <span v-if="look === 'demo'" class="flex flex-1 items-center justify-center rounded bg-foreground/80"><span class="border-y-[6px] border-y-transparent border-l-[10px] border-l-background" /></span>
            <span v-else-if="look === 'number'" class="text-center font-semibold text-3xl tracking-tighter">10x</span>
            <template v-else><span class="h-2.5 rounded-full bg-foreground/70" /><span class="h-2.5 w-3/4 rounded-full bg-foreground/70" /><span class="mt-1 h-1.5 rounded-full bg-foreground/25" /><span class="h-1.5 w-5/6 rounded-full bg-foreground/25" /></template>
          </span>
          <span class="self-center"><span class="block font-medium">{{ title }}</span><span class="mt-1 block text-muted-foreground text-sm">{{ why }}</span></span>
        </li>
      </ol>
    </template>

    <template v-else-if="doc === 'post'">
      <h3 class="text-balance font-semibold text-3xl leading-tight tracking-tight">Last night, five agents built our landing page</h3>
      <p class="mt-4 leading-relaxed">We went to bed with one sentence in a chat. In the morning there was a comparison, a brief and two designs, and one question waiting for us.</p>
      <p class="mt-4 text-muted-foreground leading-relaxed">Steward runs agents on your own server. You see each step while it happens. When something matters, the work stops and asks.</p>
      <p class="mt-4 text-muted-foreground leading-relaxed">It is free and open source. Setup takes one command.</p>
    </template>
  </article>
</template>
