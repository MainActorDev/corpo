<script setup lang="ts">
import type { AgentDetail, AgentFields, AgentSavedAnswer, AgentVersionAnswer } from '../../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@repo/shadcn-vue/components/ui/dialog'
import { computed, ref } from 'vue'
import { fieldWords, limitNames, limitTitles, limitWord, touches } from '../../state/agents'
import { announce } from '../../state/announce'
import { grouped, when } from '../../state/format'
import { changed, useAnswer } from '../../state/live'
import { useSending } from '../../state/sending'
import Ask from '../Ask.vue'
import Head from '../Head.vue'
import Loading from '../Loading.vue'
import TextFile from '../TextFile.vue'

/** Every version, newest first. An old one can be read, and the way back to it is a new version. */
const props = defineProps<{ agent: AgentDetail }>()
const emit = defineEmits<{ reload: [] }>()
const shown = ref<number | null>(null)
const old = useAnswer<AgentVersionAnswer>(() => shown.value === null ? null : `/api/agents/${props.agent.id}/versions/${shown.value}`)
const facts = computed(() => {
  const v = old.data?.version
  return v ? [['Name', v.name], ['What it does', v.about || 'Nothing yet'], ['Department', v.department || 'None'], ['Longest answer', v.maxOutputTokens === null ? 'Not set' : `${grouped(v.maxOutputTokens)} tokens`], ...limitNames.map(k => [limitTitles[k], v.limits[k] === null ? 'The same as everyone' : limitWord(k, v.limits[k]!)])] : []
})
function what(v: AgentDetail['versions'][number]): string {
  if (v.nr === 1) return 'The first version'
  const words = v.changed.map((k: keyof AgentFields) => fieldWords[k])
  const all = words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? 'nothing'
  return `Changed: ${all}`
}

const target = ref<number | 'original'>('original')
const asking = ref(false)
const { busy, problem, send } = useSending(() => `restore-agent:${props.agent.id}`)
function ask(version: number | 'original') {
  target.value = version
  problem.value = null
  asking.value = true
}
async function restore() {
  const done = await send<AgentSavedAnswer>(`/api/agents/${props.agent.id}/restore`, { basedOn: props.agent.version, version: target.value })
  if (!done)
    // Somebody else was faster. With the newest version the same button works.
    return void (problem.value?.code === 'changed' && emit('reload'))
  asking.value = false
  changed(touches(props.agent.id), done.asOf)
  announce(`Saved as version ${done.version}`)
}
</script>

<template>
  <section class="pb-2" data-name="Versions">
    <Head title="Versions" as="h3" :count="agent.versions.length"><Button v-if="agent.can.restoreOriginal && !agent.isOriginal" size="sm" variant="ghost" class="text-muted-foreground" @click="ask('original')">Go back to Corpo's original</Button></Head>
    <ul class="divide-y divide-border/60 border-t">
      <li v-for="v in agent.versions" :key="v.nr" class="flex flex-wrap items-center gap-x-3 px-4 py-1.5 text-[13px]" :data-version="v.nr">
        <span class="data w-6 shrink-0">{{ v.nr }}</span>
        <span class="min-w-40 flex-1"><span class="block">{{ what(v) }}</span><span class="block truncate text-muted-foreground text-xs"><span class="data">{{ when(v.createdAt) }}</span>, {{ v.by ?? 'Corpo' }}</span></span>
        <span class="flex gap-1"><Button size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Show version ${v.nr}`" @click="shown = v.nr">Show</Button><Button v-if="v.nr !== agent.version" size="sm" variant="ghost" class="text-muted-foreground" :aria-label="`Go back to version ${v.nr}`" @click="ask(v.nr)">Go back to this one</Button><span v-else class="flex items-center px-2.5 text-muted-foreground text-xs">Now</span></span>
      </li>
    </ul>
  </section>

  <Dialog :open="shown !== null" @update:open="shown = null">
    <DialogContent class="max-h-[85dvh] overflow-y-auto sm:max-w-3xl" data-old-version>
      <DialogHeader><DialogTitle>Version {{ shown }}</DialogTitle><DialogDescription>{{ old.data ? `Made ${when(old.data.version.createdAt)}. It can only be read here.` : 'It can only be read here.' }}</DialogDescription></DialogHeader>
      <Loading v-if="!old.data" :problem="old.problem" @retry="old.reload" />
      <template v-else>
        <dl class="grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2"><div v-for="[k, v] in facts" :key="k" class="flex gap-3"><dt class="w-36 shrink-0 text-muted-foreground max-sm:w-28">{{ k }}</dt><dd class="[overflow-wrap:anywhere]">{{ v }}</dd></div></dl>
        <TextFile path="Instructions" language="md" :text="old.data.version.prompt" />
      </template>
    </DialogContent>
  </Dialog>
  <Ask
    v-model:open="asking" :title="target === 'original' ? 'Go back to Corpo\'s original?' : `Go back to version ${target}?`" yes="Go back" :busy="busy" :problem="problem" failed="Not changed."
    :says="target === 'original' ? 'It takes only the instructions and the longest answer that Corpo wrote. Everything else stays. It makes a new version, so nothing is lost.' : 'It makes a new version with everything from that one, so nothing is lost. It counts for tasks that start after this.'" @yes="restore"
  />
</template>
