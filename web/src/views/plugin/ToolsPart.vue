<script setup lang="ts">
import type { PluginInfo, TryPluginAnswer } from '../../../../server/src/api-types.ts'
import type { DockerState } from '../../state/containers'
import { ChevronDownIcon, WrenchIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@repo/shadcn-vue/components/ui/collapsible'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { announce } from '../../state/announce'
import { serverNow } from '../../state/clock'
import { took, when } from '../../state/format'
import { changed } from '../../state/live'
import { fieldsOf, plain } from '../../state/plugin-tools'
import { useSending } from '../../state/sending'
import Failed from '../../parts/Failed.vue'
import Head from '../../parts/Head.vue'
import PluginLog from '../../parts/PluginLog.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import TextFile from '../../parts/TextFile.vue'

/** The tools that an installed plugin brings, and "Try it", which starts their program once. The result is only kept while this page is open. */
const props = defineProps<{ plugin: PluginInfo, docker: DockerState }>()
/** So many fields and unnamed tools are shown. A stranger can send hundreds. */
const MOST = { fields: 30, others: 10 }
const isReady = computed(() => props.docker === 'ready' || props.docker === 'asking')
const { busy, problem, send, forget } = useSending(() => `try:${props.plugin.id}`, true)
const result = shallowRef<(TryPluginAnswer & { at: number }) | null>(null)
const button = ref<InstanceType<typeof Button> | null>(null)

/** Other files are another program, so what was found out about the last one is not true any more. */
const files = computed(() => JSON.stringify([props.plugin.version, props.plugin.ownTools, props.plugin.services, props.plugin.update !== null]))
watch(files, () => {
  result.value = null
  problem.value = null
  forget()
})
async function tryIt() {
  const before = files.value
  result.value = null
  const done = await send<TryPluginAnswer>(`/api/plugins/${props.plugin.id}/try`)
  if (done && files.value === before) {
    result.value = { ...done, at: serverNow() }
    announce(done.works ? `The program of ${props.plugin.name} works` : `The program of ${props.plugin.name} does not work. ${done.why ?? ''}`)
    changed(['/api/plugins', '/api/containers'], done.asOf)
  }
  // A button that is off for a moment loses the focus.
  await nextTick()
  if (document.activeElement === document.body)
    (button.value?.$el as HTMLElement | undefined)?.focus()
}
const tried = (name: string) => {
  const t = result.value?.tools.find(x => x.name === name)
  // When the program did not start, nobody knows more about each tool.
  return t && (t.works || t.why) ? { ...t, fields: t.takes ? fieldsOf(t.takes) : null } : null
}
const others = computed(() => result.value?.others.map(o => plain(o, 60)) ?? [])
</script>

<template>
  <section class="border-t text-[13px]" data-name="Tools">
    <Head as="h3" title="Tools for agents" :count="plugin.ownTools.length"><Button ref="button" size="sm" variant="outline" :disabled="busy || !isReady" aria-describedby="try-says" data-try @click="tryIt">Try it</Button></Head>
    <p id="try-says" class="max-w-2xl px-4 pb-2.5 text-muted-foreground leading-5">{{ isReady ? '"Try it" starts their program once, asks which tools it has, and ends it. No tool is used. This can take a minute.' : 'They can be tried when Docker is ready. The top of this page says what is missing.' }}</p>
    <div v-if="busy" class="border-t bg-inset px-4 py-2.5" role="status" data-tried="busy"><StatusLabel status="working" word="Starting the program" /><p class="mt-0.5 text-muted-foreground">This can take a minute. You can go on with other things, but the result is shown only here.</p></div>
    <Failed v-else-if="problem" :problem="problem" what="Not tried." class="border-t px-4 py-2.5" @again="tryIt" />
    <div v-else-if="result" class="space-y-1 border-t bg-inset px-4 py-2.5 leading-5 [overflow-wrap:anywhere]" :data-tried="result.works ? 'works' : 'fails'">
      <p class="flex flex-wrap items-center gap-x-3"><StatusLabel :status="result.works ? 'ok' : 'off'" :word="result.works ? 'The program works' : 'The program does not work'" /><span class="data text-muted-foreground">Tried {{ when(result.at) }}<template v-if="result.ms !== null">, ready after {{ took(result.ms) }}</template></span></p>
      <p v-if="result.why" data-why>{{ result.why }}</p>
      <div v-if="others.length" data-not-named><p>It offers {{ others.length === 1 ? 'a tool' : `${others.length} tools` }} that it did not name before the install. No agent gets {{ others.length === 1 ? 'it' : 'them' }}:</p><ul class="data list-disc pl-5 text-muted-foreground"><li v-for="(o, i) in others.slice(0, MOST.others)" :key="i"><bdi>{{ o }}</bdi></li><li v-if="others.length > MOST.others">{{ others.length - MOST.others }} more</li></ul></div>
      <PluginLog :log="result.log" />
    </div>
    <ul class="divide-y divide-border/60 border-t">
      <li v-for="t in plugin.ownTools" :key="t.name" class="flex min-h-11 items-start gap-3 px-4 py-2" :data-tool="t.name">
        <WrenchIcon class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div class="flex-1 leading-5 [overflow-wrap:anywhere]">
          <div class="flex flex-wrap items-center gap-x-3"><p class="data font-medium">{{ t.name }}</p><StatusLabel v-if="tried(t.name)" :status="tried(t.name)!.works ? 'ok' : 'off'" :word="tried(t.name)!.works ? 'Works' : 'Does not work'" /></div>
          <p class="text-muted-foreground">{{ t.does }}</p>
          <p v-if="tried(t.name)?.why" data-tool-why>{{ tried(t.name)!.why }}</p>
          <template v-if="tried(t.name)?.fields">
            <p v-if="!tried(t.name)!.fields!.length" class="mt-1" data-takes="nothing">It takes nothing.</p>
            <template v-else>
              <p class="mt-1" data-takes>It takes:</p>
              <dl class="mt-0.5 space-y-1 border-l pl-3"><div v-for="f in tried(t.name)!.fields!.slice(0, MOST.fields)" :key="f.name" :data-field="f.name"><dt><span class="data">{{ f.name }}</span><span class="text-muted-foreground">, {{ f.type }}{{ f.isNeeded ? '' : ', may be left out' }}</span></dt><dd v-if="f.about" class="text-muted-foreground text-xs leading-5"><bdi>{{ f.about }}</bdi></dd></div></dl>
              <p v-if="tried(t.name)!.fields!.length > MOST.fields" class="pl-3 text-muted-foreground">{{ tried(t.name)!.fields!.length - MOST.fields }} more</p>
            </template>
            <Collapsible v-slot="{ open }"><CollapsibleTrigger class="tap flex min-h-8 items-center gap-2 rounded-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11" :aria-label="`The whole form of ${t.name}`" data-form><ChevronDownIcon :class="['size-3.5', !open && '-rotate-90']" />The whole form</CollapsibleTrigger><CollapsibleContent class="pt-1"><TextFile :path="`Form of ${t.name}`" language="json" :text="plain(JSON.stringify(tried(t.name)!.takes, null, 2))" content-class="max-h-80" /></CollapsibleContent></Collapsible>
          </template>
        </div>
      </li>
    </ul>
  </section>
</template>
