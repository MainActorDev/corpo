<script setup lang="ts">
import type { PluginsAnswer } from '../../../server/src/api-types.ts'
import { InfoIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { useTitle } from '@vueuse/core'
import { computed, ref, watch } from 'vue'
import Loading from '../parts/Loading.vue'
import BackBar from '../shell/BackBar.vue'
import { useAnswer } from '../state/live'
import { pluginAt } from '../state/plugin-at'
import PluginFrame from './plugin/PluginFrame.vue'

/** The page that a plugin brings, below the bar of Corpo. */
const props = defineProps<{ id: string }>()
const answer = useAnswer<PluginsAnswer>('/api/plugins')
const p = computed(() => answer.data?.plugins.find(x => x.id === props.id))
/** It was here while this page was open. */
const was = ref(false)
watch(p, now => { if (now?.page) was.value = true }, { immediate: true })
/** The lock was tried in Chrome and in the engine of Safari. Until Firefox is tried too, no page opens there. Who made a plugin is only what it says itself, so it cannot decide this. */
const untried = computed(() => navigator.userAgent.includes('Firefox/'))
useTitle(() => `${p.value?.page?.title ?? 'Plugin'} - Corpo`)

const bar = ref<InstanceType<typeof BackBar> | null>(null)
/** Out of the page with Escape. */
const toBar = () => (bar.value?.$el as HTMLElement | undefined)?.querySelector<HTMLElement>('a, button')?.focus()
</script>

<template>
  <main class="flex flex-col" data-plugin-view>
    <BackBar ref="bar" :title="p?.page?.title ?? 'Plugin'" back="/plugins" back-name="Back to the plugins">
      <Button v-if="p?.page" variant="ghost" size="sm" as-child><RouterLink :to="pluginAt(p.id)" :aria-label="`About the plugin ${p.name}`" data-about-plugin><InfoIcon /><span class="max-md:hidden">About this plugin</span></RouterLink></Button>
    </BackBar>
    <Loading v-if="!answer.data" class="flex-1" :problem="answer.problem" @retry="answer.reload" />
    <div v-else-if="!p?.page" class="px-4 py-4 text-[13px]" role="status" data-no-plugin-page>
      <p class="font-medium text-[15px] leading-5">{{ was ? 'This plugin was removed' : p ? 'This plugin has no page' : 'This plugin is not installed' }}</p>
      <p class="mt-0.5 text-muted-foreground">{{ was ? 'So its page is closed. Your briefs and your schedules are still there.' : p ? 'It has only what its facts say.' : 'Its page opens after the install.' }}</p>
      <Button variant="outline" class="mt-3" as-child><RouterLink :to="was ? '/plugins' : pluginAt(id)">{{ was ? 'Open the plugins' : 'Look at the plugin' }}</RouterLink></Button>
    </div>
    <p v-else-if="untried" class="px-4 py-4 text-[13px]" role="status" data-untried>Corpo does not open pages of plugins in Firefox yet, because the lock around them was not tried there. Open Corpo in Chrome or Safari to see it.</p>
    <PluginFrame v-else :id="p.id" :key="p.id" class="min-h-0 flex-1" :version="p.version" :title="p.page.title" :data="p.data.map(d => d.id)" @leave="toBar" />
  </main>
</template>
