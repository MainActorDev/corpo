<script setup lang="ts">
import { AlertCircleIcon, CheckCircleIcon, EyeIcon, EyeOffIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { ref, watch } from 'vue'
import { LoaderIcon } from '../elements/loader'
import { keyProblem, keyWorks } from '../state'

/** A key field that tests the connection before it saves. */
const props = defineProps<{ provider: string, works?: boolean }>()
const emit = defineEmits<{ works: [key: string] }>()
const key = ref('')
const show = ref(false)
const state = ref<'idle' | 'busy' | 'bad' | 'good'>(props.works ? 'good' : 'idle')
watch(key, () => state.value = 'idle')
watch(() => props.provider, () => key.value = '')
function test() {
  state.value = 'busy'
  const tried = key.value
  setTimeout(() => {
    state.value = keyWorks(tried) ? 'good' : 'bad'
    if (state.value === 'good')
      emit('works', tried)
  }, 900)
}
</script>

<template>
  <form data-key-test @submit.prevent="test">
    <Label :for="`key-${provider}`">{{ provider }} key</Label>
    <div class="mt-2 flex gap-2 max-sm:flex-col">
      <div class="relative flex-1"><Input :id="`key-${provider}`" v-model="key" :type="show ? 'text' : 'password'" autocomplete="off" placeholder="sk-" class="h-11 bg-background pr-12 font-mono max-md:text-base" :aria-invalid="state === 'bad' || undefined" aria-describedby="key-result" /><button type="button" class="absolute top-0 right-0 flex size-11 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50" :aria-label="show ? 'Hide key' : 'Show key'" @click="show = !show"><EyeOffIcon v-if="show" class="size-4" /><EyeIcon v-else class="size-4" /></button></div>
      <Button type="submit" size="lg" class="h-11" :variant="state === 'good' ? 'outline' : 'default'" :disabled="!key.trim() || state === 'busy'"><span v-if="state === 'busy'" class="inline-flex animate-spin"><LoaderIcon /></span>{{ state === 'busy' ? 'Testing' : 'Test connection' }}</Button>
    </div>
    <p id="key-result" role="status" class="mt-2 flex min-h-5 items-start gap-1.5 text-sm">
      <template v-if="state === 'bad'"><AlertCircleIcon class="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400" /><span class="text-red-600 dark:text-red-400">{{ keyProblem }}</span></template>
      <template v-else-if="state === 'good'"><CheckCircleIcon class="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-400" />Connected. {{ provider }} answered in 0.8 seconds.</template>
      <span v-else class="text-muted-foreground">Sample key that works: sk-sample-1234. It stays on your server.</span>
    </p>
  </form>
</template>
