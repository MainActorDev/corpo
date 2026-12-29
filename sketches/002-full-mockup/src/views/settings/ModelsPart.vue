<script setup lang="ts">
import { AlertCircleIcon, CheckCircleIcon, PlugZapIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import KeyTest from '../../parts/KeyTest.vue'
import { connectModel, settings, stats } from '../../state'

const fixing = ref('')
const off = computed(() => settings.models.filter(m => m.state === 'off'))
const on = computed(() => settings.models.filter(m => m.state === 'ok'))
const testing = ref('')
const tested = ref('')
function test(id: string) {
  testing.value = id
  tested.value = ''
  setTimeout(() => {
    testing.value = ''
    tested.value = id
  }, 900)
}
</script>

<template>
  <div>
    <h2 class="font-semibold text-3xl tracking-tight">AI models</h2>

    <section v-for="m in off" :key="m.id" class="mt-7 rounded-2xl bg-muted p-6 max-sm:p-5" :data-name="`${m.name}, disconnected`" :data-model="m.id" data-state="off">
      <div class="flex items-start gap-4"><span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-background"><AlertCircleIcon class="size-5 text-orange-600 dark:text-orange-400" /></span><div class="flex-1"><h3 class="font-semibold text-xl tracking-tight">{{ m.name }} is disconnected</h3><p class="mt-1 text-balance text-muted-foreground">{{ m.problem }}</p></div></div>
      <div class="mt-5 sm:pl-15"><KeyTest v-if="fixing === m.id" :provider="m.name" @works="key => { connectModel(m.id, key); fixing = '' }" /><Button v-else @click="fixing = m.id">Add a new key</Button></div>
    </section>

    <section v-for="m in on" :key="m.id" class="border-b py-7 last:border-0" :data-name="m.name" :data-model="m.id" data-state="ok">
      <div class="flex items-center gap-4 max-sm:flex-wrap"><span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted"><PlugZapIcon class="size-5" /></span><div class="flex-1"><h3 class="font-semibold text-xl tracking-tight">{{ m.name }}</h3><p class="mt-0.5 text-muted-foreground text-sm">{{ m.use }}, key {{ m.key }}</p></div><p class="flex items-center gap-1.5 text-sm" role="status"><CheckCircleIcon class="size-4 text-green-600 dark:text-green-400" />Connected</p></div>
      <div v-if="m.id === 'anthropic'" class="mt-6 sm:pl-15" data-name="Plan">
        <div class="flex items-baseline justify-between"><p><span class="font-semibold text-3xl tabular-nums tracking-tight">{{ stats.plan }}%</span><span class="ml-2 text-muted-foreground text-sm">of the plan used</span></p><p class="text-muted-foreground text-sm">Resets Monday</p></div>
        <div class="relative mt-3 h-3 rounded-full bg-muted"><div class="h-full rounded-full bg-foreground" :style="{ width: `${stats.plan}%` }" /><span class="-top-1 absolute h-5 w-0.5 bg-foreground" :style="{ left: `${settings.planStop}%` }" /></div>
        <p class="mt-2 text-right text-muted-foreground text-xs">Agents pause at {{ settings.planStop }}%</p>
      </div>
      <div class="mt-4 flex items-center gap-3 sm:pl-15"><Button size="sm" variant="outline" :disabled="testing === m.id" @click="test(m.id)">{{ testing === m.id ? 'Testing' : 'Test connection' }}</Button><p class="text-muted-foreground text-sm" role="status">{{ tested === m.id ? 'It works. Tested just now' : `Checked ${m.checked}` }}</p></div>
    </section>
  </div>
</template>
