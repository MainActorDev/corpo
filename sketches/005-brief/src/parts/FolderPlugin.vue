<script setup lang="ts">
import type { PluginsAnswer } from '../../../../server/src/api-types.ts'
import type { CatalogueAnswer, InstallAnswer } from '../missing'
import { CalendarClockIcon, GraduationCapIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import Failed from '@web/parts/Failed.vue'
import Head from '@web/parts/Head.vue'
import Loading from '@web/parts/Loading.vue'
import NotFound from '@web/parts/NotFound.vue'
import PluginMark from '@web/parts/PluginMark.vue'
import StatusLabel from '@web/parts/StatusLabel.vue'
import BackBar from '@web/shell/BackBar.vue'
import { announce } from '@web/state/announce'
import { money } from '@web/state/format'
import { changed, useAnswer } from '@web/state/live'
import { useSending } from '@web/state/sending'
import { computed, nextTick, ref } from 'vue'
import { planWord } from '../state'
import LeftToDo from './LeftToDo.vue'

/** The page of a plugin from the folder, before and after its install. Built like the approved plugin page. */
const props = defineProps<{ id: string }>()
const answer = useAnswer<CatalogueAnswer>('/api/catalogue')
const plugins = useAnswer<PluginsAnswer>('/api/plugins')
const p = computed(() => answer.data?.plugins.find(x => x.id === props.id))
const facts = computed(() => p.value ? [['Version', p.value.version], ['By', p.value.publisher]] : [])
const has = (id: string) => !!plugins.data?.plugins.some(x => x.id === id)
const { busy, problem, send } = useSending(() => `install:${props.id}`)
const box = ref<HTMLElement | null>(null)
async function install() {
  const done = await send<InstallAnswer>(`/api/catalogue/${props.id}/install`)
  if (!done)
    return
  changed(['/api/catalogue', '/api/skills', '/api/agents'], done.asOf)
  announce(`${p.value!.name} is installed`)
  // The button is gone. What comes next stands where the owner reads on.
  for (let i = 0; i < 40 && !box.value?.querySelector('[data-todo-title]'); i++) await new Promise(r => setTimeout(r, 25))
  await nextTick()
  box.value?.querySelector<HTMLElement>('[data-todo-title]')?.focus()
}
const fact = 'flex min-h-11 items-center gap-3 px-4 py-1.5 text-[13px]'
</script>

<template>
  <main class="flex flex-col" data-name="Plugin">
    <BackBar :title="p?.name ?? 'Plugin'" back="/plugins" back-name="Back to the plugins" />
    <Loading v-if="!answer.data || !plugins.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <NotFound v-else-if="!p" what="There is no such plugin." to="/plugins" back="Open the plugins" />
    <div v-else ref="box" class="@container flex-1 overflow-y-auto" data-plugin-page>
      <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3" data-name="About">
        <PluginMark :id="p.id" class="size-10" />
        <div class="min-w-56 flex-1"><h2 class="flex flex-wrap items-center gap-x-3 font-semibold text-lg leading-6 tracking-tight">{{ p.name }}<StatusLabel v-if="p.installed" status="ok" word="Installed" class="font-normal tracking-normal" /></h2><p class="max-w-2xl text-[13px] text-muted-foreground leading-5">{{ p.about }}</p></div>
        <dl class="flex divide-x" aria-label="Facts"><div v-for="[k, v] in facts" :key="k" class="px-4 first:pl-0"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[13px]!">{{ v }}</dd></div></dl>
        <Button v-if="!p.installed" class="max-sm:w-full" :disabled="busy" data-install @click="install">Install</Button>
        <Failed :problem="problem" :busy="busy" what="Not installed." class="w-full" @again="install" />
      </header>
      <div class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="@4xl:border-r @max-4xl:order-last @max-4xl:border-t">
          <section data-name="Brings">
            <Head as="h3" title="What it brings" />
            <ul class="divide-y divide-border/60 border-t">
              <li v-for="s in p.skills" :key="s.id" :class="fact"><GraduationCapIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1"><span class="font-medium">The skill <RouterLink v-if="p.installed" :to="`/company/skills/${s.id}`" class="open tap inline-flex items-center">{{ s.name }}</RouterLink><template v-else>{{ s.name }}</template></span><span class="block text-muted-foreground text-xs leading-5">It tells an agent how to choose the stories and how to write them.</span></span></li>
              <li v-if="p.suggested" :class="fact"><CalendarClockIcon class="size-4 shrink-0 text-muted-foreground" /><span class="flex-1"><span class="font-medium">A suggested schedule, off until you switch it on</span><span class="block text-muted-foreground text-xs leading-5">{{ planWord(p.suggested) }}, at most {{ p.suggested.limits.ms / 60_000 }} minutes and {{ money(p.suggested.limits.micros) }} for each brief</span></span></li>
            </ul>
          </section>
          <section class="border-t" data-name="Needs">
            <Head as="h3" title="What it needs" :count="p.needs.length" />
            <ul class="divide-y divide-border/60 border-t"><li v-for="n in p.needs" :key="n.id" :class="fact"><PluginMark :id="n.id" /><span class="flex-1"><RouterLink :to="`/plugins/${n.id}`" class="open tap inline-flex items-center font-medium">{{ n.name }}</RouterLink><span class="block text-muted-foreground text-xs leading-5">{{ n.why }}</span></span><StatusLabel :status="has(n.id) ? 'ok' : 'off'" :word="has(n.id) ? 'Installed' : 'Missing'" /></li></ul>
          </section>
          <section class="border-t px-4 py-3 text-[13px]" data-name="Not run"><h3 class="font-medium">What Corpo does not run</h3><p class="mt-0.5 max-w-2xl text-muted-foreground leading-5">A plugin can hold programs, servers and hooks. Corpo never runs them. It takes only the skill and the suggested schedule, and both are text.</p></section>
        </div>
        <aside><LeftToDo v-if="p.installed" :plugin="p" /><section v-else class="px-4 py-3 text-[13px]" data-name="After the install"><h3 class="font-medium">After the install</h3><p class="mt-0.5 text-muted-foreground leading-5">Nothing starts by itself, and no agent gets anything. You choose the agent and switch on the schedule.</p></section></aside>
      </div>
    </div>
  </main>
</template>
