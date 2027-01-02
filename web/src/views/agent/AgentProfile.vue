<script setup lang="ts">
import type { AgentAnswer, AgentsAnswer, LimitsAnswer, PauseAgentAnswer, PluginsAnswer, RemovedAnswer } from '../../../../server/src/api-types.ts'
import { ChevronDownIcon, CopyIcon, EllipsisIcon, PauseIcon, PencilIcon, PlayIcon, Trash2Icon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@repo/shadcn-vue/components/ui/collapsible'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@repo/shadcn-vue/components/ui/dropdown-menu'
import { computed, nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import { boundsOf, hoursOf, limitNames, limitTitles, limitWord, touches } from '../../state/agents'
import { announce } from '../../state/announce'
import { useCopy } from '../../parts/run/copy'
import { useEdit } from './edit'
import { count, grouped, when } from '../../state/format'
import { changed, useAnswer } from '../../state/live'
import { toolWord } from '../../state/plugin-tools'
import { useSending } from '../../state/sending'
import AgentFields from '../../parts/agent/AgentFields.vue'
import ModelPart from '../../parts/agent/ModelPart.vue'
import PluginRow from '../../parts/agent/PluginRow.vue'
import VersionsPart from '../../parts/agent/VersionsPart.vue'
import WorkPart from '../../parts/agent/WorkPart.vue'
import Ask from '../../parts/Ask.vue'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import Loading from '../../parts/Loading.vue'
import RoleMark from '../../parts/RoleMark.vue'
import AgentSkills from '../../parts/skill/AgentSkills.vue'
import TextFile from '../../parts/TextFile.vue'

/** One agent: what it does, what it is, and the ways to change it. */
const props = defineProps<{ answer: AgentAnswer }>()
const emit = defineEmits<{ reload: [] }>()
const router = useRouter()
const a = computed(() => props.answer.agent)
const box = ref<HTMLElement | null>(null)
const focusOn = (what: string) => void nextTick(() => box.value?.querySelector<HTMLElement>(what)?.focus())

const limits = useAnswer<LimitsAnswer>('/api/limits')
const all = useAnswer<AgentsAnswer>('/api/agents')
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
const toolsOf = (id: string) => plugins.data?.plugins.find(p => p.id === id)?.ownTools
const bounds = computed(() => limits.data ? boundsOf(limits.data) : null)
const edit = useEdit(a, bounds, () => emit('reload'), focusOn)
const { kept, wrong, saving, problem, conflict, leaving } = edit
const { copied, copy } = useCopy()

const pausing = useSending(() => `pause-agent:${a.value.id}`)
async function pause(paused: boolean) {
  const done = await pausing.send<PauseAgentAnswer>(`/api/agents/${a.value.id}/pause`, { paused })
  if (!done)
    return
  changed(touches(a.value.id), done.asOf)
  announce(paused ? `${a.value.name} is paused` : `The pause of ${a.value.name} is over`)
  // The button in the line of the pause goes away with the line.
  focusOn('[data-more]')
}

const asking = ref(false)
const remover = useSending(() => `remove-agent:${a.value.id}`)
/** The entry of the menu that opened the question is gone, so the focus goes to the button of the menu. */
function backToMenu(e: Event) {
  e.preventDefault()
  focusOn('[data-more]')
}
async function remove() {
  const { id, name } = a.value
  const done = await remover.send<RemovedAnswer>(`/api/agents/${id}/remove`)
  if (!done)
    return
  edit.forget()
  await router.push('/company')
  changed(['/api/agents', '/api/plugins', '/api/models'], done.asOf)
  announce(`${name} is removed`)
}

const facts = computed(() => [['Runs this week', String(a.value.runsWeek)], ['Time this week', hoursOf(a.value.weekMs)], ['Tokens this week', count(a.value.tokensWeek)]])
const about = computed(() => [
  ['Department', a.value.department || 'None'], ['Longest answer', a.value.maxOutputTokens === null ? 'Not set' : `${grouped(a.value.maxOutputTokens)} tokens`],
  ['Made by', a.value.builtin ? 'Corpo' : a.value.versions.at(-1)?.by ?? 'Corpo'], ['Works here since', when(a.value.versions.at(-1)!.createdAt)],
])
const fact = 'flex min-h-7 items-center gap-3 px-4 text-[13px] max-md:min-h-9'
</script>

<template>
  <div ref="box" class="flex flex-col" data-profile>
    <div class="@container flex-1 overflow-y-auto">
      <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3" data-name="About">
        <RoleMark :name="a.name" class="size-10" />
        <div class="min-w-48 flex-1 [overflow-wrap:anywhere]"><h2 class="font-semibold text-lg leading-6 tracking-tight">{{ a.name }}</h2><p class="text-[13px] text-muted-foreground leading-5">{{ a.about }}</p></div>
        <dl class="flex items-stretch divide-x max-md:order-last max-md:w-full" aria-label="Its numbers"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 max-md:flex-1 max-md:px-2.5"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[15px]!" :data-fact="k">{{ v }}</dd></div></dl>
        <div class="flex items-center gap-1.5">
          <Button v-if="!kept" size="sm" data-edit @click="edit.start"><PencilIcon class="size-3.5" />Edit</Button>
          <DropdownMenu v-if="a.can.copy || a.can.pause || a.can.remove">
            <DropdownMenuTrigger as-child><Button size="icon-sm" variant="outline" aria-label="More for this agent" data-more><EllipsisIcon /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" class="w-48">
              <DropdownMenuItem v-if="a.can.copy" @select="router.push(`/company/hire?from=${a.id}`)"><CopyIcon />Make a copy</DropdownMenuItem>
              <DropdownMenuItem v-if="a.can.pause" @select="pause(!a.paused)"><PlayIcon v-if="a.paused" /><PauseIcon v-else />{{ a.paused ? 'End the pause' : 'Pause' }}</DropdownMenuItem>
              <DropdownMenuItem v-if="a.can.remove" @select="asking = true"><Trash2Icon />Remove</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <div v-if="a.paused" class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-inset px-4 py-2 text-[13px]" data-paused><PauseIcon class="size-3.5 shrink-0 text-muted-foreground" /><p class="min-w-48 flex-1"><span class="font-medium">Paused.</span> It gets no new work. What it has already goes on.</p><Button size="sm" variant="outline" :disabled="pausing.busy.value" @click="pause(false)">End the pause</Button></div>
      <Failed :problem="pausing.problem.value" :busy="pausing.busy.value" what="Not changed." class="border-b px-4 py-2" @again="pause(!a.paused)" />

      <div class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="@4xl:border-r">
          <template v-if="kept">
            <Loading v-if="!limits.data || !bounds" :problem="limits.problem" @retry="limits.reload" />
            <form v-else id="agent-form" novalidate aria-label="Change this agent" data-agent-form @submit.prevent="edit.save"><AgentFields v-model="kept.now" :departments="all.data?.departments ?? []" :bounds="bounds" :everyone="a.limitsForAll" :wrong="wrong" /></form>
          </template>
          <template v-else>
            <WorkPart :agent="a" />
            <section class="border-t p-4" data-name="Instructions">
              <TextFile path="Instructions" language="md" :text="a.prompt" content-class="max-h-[36rem]" />
              <Collapsible v-if="a.added" v-slot="{ open }" class="mt-3">
                <CollapsibleTrigger class="tap flex min-h-8 items-center gap-2 rounded-sm text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronDownIcon :class="['size-3.5 text-muted-foreground', !open && '-rotate-90']" />What Corpo adds</CollapsibleTrigger>
                <CollapsibleContent class="pt-1" data-added><p class="mb-2 text-[13px] text-muted-foreground">These rules come after your text. They cannot be changed.</p><TextFile path="Added by Corpo" language="md" :text="a.added" content-class="max-h-[36rem]" /></CollapsibleContent>
              </Collapsible>
            </section>
          </template>
        </div>

        <aside class="divide-y max-@4xl:border-t">
          <AgentSkills :answer="answer" />
          <ModelPart :agent="a" />
          <section class="pb-2" data-name="Tools">
            <Head title="Tools and plugins" as="h3" />
            <ul v-if="a.can.plugins" class="divide-y divide-border/60 border-y"><PluginRow v-for="p in a.plugins" :key="p.id" :plugin="p" :answer="answer" :tools="toolsOf(p.id)" /></ul>
            <p v-else class="px-4 text-[13px] text-muted-foreground" data-no-plugins>The {{ a.name }} works without plugins.</p>
            <p class="mt-2.5 px-4 text-muted-foreground text-xs">It has these {{ a.tools.length }} tools now:</p>
            <ul class="data flex flex-wrap gap-x-4 px-4 pt-1" data-tools><li v-for="t in a.tools" :key="t" class="[overflow-wrap:anywhere]">{{ toolWord(t) }}</li></ul>
          </section>
          <template v-if="!kept">
            <section class="pb-2" data-name="Limits">
              <Head title="Limits" as="h3" />
              <dl><div v-for="k in limitNames" :key="k" :class="fact"><dt class="w-36 shrink-0 text-muted-foreground">{{ limitTitles[k] }}</dt><dd :data-limit="k"><span class="data">{{ limitWord(k, a.limits[k] ?? a.limitsForAll[k]) }}</span><span v-if="a.limits[k] === null" class="text-muted-foreground text-xs">, the same as everyone</span></dd></div></dl>
            </section>
            <section class="pb-2" data-name="About this agent">
              <Head title="About this agent" as="h3" />
              <dl><div v-for="[k, v] in about" :key="k" :class="fact"><dt class="w-36 shrink-0 text-muted-foreground">{{ k }}</dt><dd class="[overflow-wrap:anywhere]">{{ v }}</dd></div></dl>
            </section>
            <VersionsPart :agent="a" @reload="emit('reload')" />
          </template>
        </aside>
      </div>
    </div>

    <!-- Outside of what scrolls, so that both ways out are always there. -->
    <div v-if="kept" class="shrink-0 space-y-2 border-t bg-background px-4 py-2.5" data-edit-bar>
      <div v-if="conflict" role="alert" class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]" data-conflict><p class="min-w-56 flex-1"><span class="font-medium text-bad">Not saved.</span> This agent was changed in the meantime. Everything you typed is still here.</p><span class="flex flex-wrap gap-1.5"><Button size="sm" variant="outline" @click="copy(edit.typed())">{{ copied ? 'Copied' : 'Copy my text' }}</Button><Button size="sm" variant="outline" @click="edit.dropping.value = true">Load the new version</Button></span></div>
      <Failed v-else :problem="problem" :busy="saving" what="Not saved. Your text is still here." @again="edit.save" />
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2"><Button type="submit" form="agent-form" :disabled="saving || !bounds">Save</Button><Button variant="ghost" @click="edit.cancel">Cancel</Button><p v-if="!conflict" class="min-w-56 flex-1 text-muted-foreground text-xs">Counts for tasks that start after this. Work that has started keeps the old text.</p></div>
    </div>

    <Ask v-model:open="asking" :title="`Remove ${a.name}?`" says="It has never worked, so nothing else is lost. This cannot be undone." yes="Remove" harm :busy="remover.busy.value" :problem="remover.problem.value" failed="Not removed." @yes="remove" @closed="backToMenu" />
    <Ask v-model:open="edit.dropping.value" title="Load the new version?" says="What you typed is dropped. Copy it first if you still need it." yes="Load it" harm :busy="a.version === kept?.basedOn" @yes="edit.loadNew" />
    <Ask :open="leaving.asking.value" title="Leave without saving?" says="What you changed is not saved, and it is lost when you leave." yes="Leave" no="Stay here" harm @update:open="leaving.answer(false)" @yes="leaving.answer(true)" />
  </div>
</template>
