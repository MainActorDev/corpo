<script setup lang="ts">
import type { PluginCallAnswer } from '../../../server/src/api-types.ts'
import { AlertCircleIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { ref } from 'vue'
import { announce } from '../state/announce'
import { problemOf } from '../state/api'
import { askForPlugin, unsaved } from '../state/plugin-changes'

/** A mark or another change that was made on the page of a plugin and did not reach the server before that page was gone. */
const busy = ref(false)
const problem = ref('')
async function again() {
  busy.value = true
  problem.value = ''
  try {
    while (unsaved.length) {
      const c = unsaved[0]!
      await askForPlugin(c.plugin, c.call) as PluginCallAnswer
      unsaved.shift()
    }
    announce('It is saved now')
  }
  catch (e) { problem.value = problemOf(e).message }
  busy.value = false
}
</script>

<template>
  <div v-if="unsaved.length" role="alert" class="flex shrink-0 flex-wrap items-center gap-3 border-b bg-bad/10 px-4 py-1.5 text-[13px]" data-unsaved>
    <AlertCircleIcon class="size-3.5 shrink-0 text-bad" />
    <p class="min-w-48 flex-1">{{ unsaved.length === 1 ? `Your last change on the page ${unsaved[0]!.page} was not saved.` : `Your last ${unsaved.length} changes on the page ${unsaved[0]!.page} were not saved.` }} {{ problem }}</p>
    <span class="flex gap-1.5"><Button size="sm" variant="outline" :disabled="busy" @click="again">Save it now</Button><Button size="sm" variant="ghost" :disabled="busy" @click="unsaved.length = 0">Leave it</Button></span>
  </div>
</template>
