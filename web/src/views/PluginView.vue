<script setup lang="ts">
import type { CatalogueAnswer, CataloguePlugin, PluginsAnswer, SpendAnswer } from '../../../server/src/api-types.ts'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'
import { useAnswer } from '../state/live'
import { accessIcons } from '../parts/access'
import Head from '../parts/Head.vue'
import Loading from '../parts/Loading.vue'
import NotFound from '../parts/NotFound.vue'
import PluginMark from '../parts/PluginMark.vue'
import SettingRow from '../parts/SettingRow.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import BackBar from '../shell/BackBar.vue'
import { added } from '../state/packages'
import AccessRow from './plugin/AccessRow.vue'
import FolderPlugin from './plugin/FolderPlugin.vue'
import ServicePart from './plugin/ServicePart.vue'

const props = defineProps<{ id: string }>()
const answer = useAnswer<PluginsAnswer>('/api/plugins')
const spend = useAnswer<SpendAnswer>('/api/spend')
const catalogue = useAnswer<CatalogueAnswer>('/api/catalogue')
const installed = computed(() => answer.data?.plugins.find(x => x.id === props.id))
/** One in the code of Corpo. All others are folders, and have another page. */
const p = computed(() => installed.value?.kind === 'corpo' ? installed.value : undefined)

// A package is in one answer while it waits, and in the other one after the install. The two come one after the other.
const inCatalogue = computed(() => catalogue.data?.plugins.find(x => x.id === props.id))
const at = (a: { asOf: string } | null) => Number(a?.asOf ?? -1)
/** It was sent a moment ago, and the catalogue that is here does not know it yet. */
const isOld = computed(() => added.value?.id === props.id && at(catalogue.data) < Number(added.value.asOf))
/** The last one that was here. */
const last = shallowRef<CataloguePlugin>()
watch(inCatalogue, (now) => { if (now) last.value = now }, { immediate: true, flush: 'sync' })
const before = computed(() => last.value?.id === props.id ? last.value : undefined)
const isBetween = computed(() => !installed.value && !inCatalogue.value && before.value !== undefined && at(answer.data) < at(catalogue.data))
watch(isBetween, (now) => { if (now) answer.reload() })
const found = computed(() => inCatalogue.value ?? (isBetween.value ? before.value : undefined))
const gone = computed(() => before.value?.waitingSince ? `${before.value.name} does not wait for an install any more. It was thrown away, or its 7 days are over.` : 'There is no such plugin. One from a file waits for 7 days, and then it is thrown away.')
const name = computed(() => installed.value?.name ?? found.value?.name ?? before.value?.name ?? 'Plugin')
const used = computed(() => spend.data?.webSearch)
const noKey = computed(() => p.value?.secret && !p.value.secret.saved)
const facts = computed(() => p.value ? [['Version', p.value.version], ...p.value.service ? [['Searches this month', String(used.value?.searches ?? 0)]] : [], ...p.value.service?.needsKey ? [['Credits', String(used.value?.credits ?? 0)]] : []] : [])
const fact = 'flex min-h-9 items-center gap-3 px-4 text-[13px] max-md:min-h-11'
useTitle(() => `${name.value} - Corpo`)
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="name" back="/plugins" back-name="Back to the plugins" />
    <Loading v-if="!answer.data || !p && (!catalogue.data || isOld)" class="flex-1" :problem="answer.problem ?? catalogue.problem" @retry="() => { answer.reload(); catalogue.reload() }" />
    <FolderPlugin v-else-if="!p && catalogue.data && (installed || found)" :id="id" :key="id" :installed="installed" :found="found" :plugins="answer.data" :catalogue="catalogue.data" @reload="catalogue.reload" />
    <NotFound v-else-if="!p" class="flex-1" :what="gone" to="/plugins" back="Open the plugins" />
    <div v-else class="@container flex-1 overflow-y-auto" data-plugin-page>
      <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3" data-name="About">
        <PluginMark :id="p.id" class="size-10" />
        <div class="min-w-56 flex-1"><h2 class="flex items-center gap-3 font-semibold text-lg leading-6 tracking-tight">{{ p.name }}<StatusLabel status="ok" word="Installed" class="font-normal tracking-normal" /></h2><p class="max-w-2xl text-[13px] text-muted-foreground leading-5">{{ p.about }}</p></div>
        <dl class="flex divide-x max-md:order-last max-md:w-full max-md:justify-between" aria-label="Facts"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0 max-md:px-2.5 max-md:last:pr-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[13px]!">{{ v }}</dd></div></dl>
      </header>
      <section v-if="noKey" class="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-ask/[0.06] px-4 py-3" data-no-key><div class="min-w-64 flex-1"><h3 class="font-semibold text-sm">It has no key</h3><p class="mt-0.5 text-[13px] text-muted-foreground">Until the key of Tavily is saved, no agent can search.</p></div><Button as-child><RouterLink to="/settings/secrets">Add the key</RouterLink></Button></section>
      <div class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="@4xl:border-r">
          <ServicePart v-if="p.service" :plugin="p.id" :service="p.service" />
          <section data-name="Access">
            <Head as="h3" title="It can" :count="p.access.length" note="Nothing else" />
            <ul class="divide-y divide-border/60 border-t"><li v-for="x in p.access" :key="x.text" :class="fact"><component :is="accessIcons[x.kind]" class="size-3.5 shrink-0 text-muted-foreground" /><span class="data w-12 shrink-0 text-muted-foreground">{{ x.kind }}</span><span>{{ x.text }}</span></li></ul>
          </section>
          <section class="border-t" data-name="Tools">
            <Head as="h3" title="Tools it adds" :count="p.tools.length" />
            <table class="rows"><thead><tr><th>Tool</th><th>What it does</th></tr></thead><tbody><tr v-for="t in p.tools" :key="t.name"><td class="data align-top pt-2!">{{ t.name }}</td><td class="w-full whitespace-normal py-2! text-muted-foreground">{{ t.does }}</td></tr></tbody></table>
          </section>
          <section class="border-y" data-name="Text from the web"><SettingRow name="Text from the web" note="A page can hold false or hostile text. Files that an agent writes after reading the web carry the label From the web" /></section>
        </div>
        <aside class="max-@4xl:border-t" data-name="Agents">
          <div class="flex min-h-10 flex-col justify-center px-4 py-2">
            <h3 class="font-medium text-[13px]">Agents that may use it</h3>
            <p class="text-muted-foreground text-xs" role="status" :data-none="!p.agents.some(a => a.allowed) || undefined">{{ p.agents.some(a => a.allowed) ? 'A change counts from the next step of the agent.' : 'No agent can use it now.' }}</p>
          </div>
          <ul class="divide-y divide-border/60 border-y"><AccessRow v-for="a in p.agents" :key="a.id" :plugin="p" :agent="a" :answer="answer.data" :class="fact" /></ul>
        </aside>
      </div>
    </div>
  </main>
</template>
