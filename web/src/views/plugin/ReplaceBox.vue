<script setup lang="ts">
import type { PluginSkillCheck, SkillAnswer } from '../../../../server/src/api-types.ts'
import { computed, ref, watch } from 'vue'
import Tick from '../../parts/Tick.vue'
import { useAnswer } from '../../state/live'
import { listed } from '../../state/skills'

/** The yes for one skill of the owner whose text the install would replace. It names who works with that text now. */
const on = defineModel<boolean>({ required: true })
const props = defineProps<{ skill: PluginSkillCheck }>()
const mine = computed(() => props.skill.existing!)
const answer = useAnswer<SkillAnswer>(() => `/api/skills/${mine.value.id}`)
const users = computed(() => answer.data?.skill.agents.filter(a => a.on))
const who = computed(() => {
  if (!users.value)
    return ''
  const of = (use: string) => users.value!.filter(a => a.use === use).map(a => a.name)
  const say = (names: string[], how: string) => names.length ? [`${listed(names)} ${names.length === 1 ? 'uses' : 'use'} it ${how}.`] : []
  return [...say(of('always'), 'always'), ...say(of('fits'), 'when it fits')].join(' ') || 'No agent uses it now.'
})
/** He said yes for the agents that he saw here. */
const isOther = ref(false)
watch(who, (now, before) => {
  if (!before || now === before || !on.value)
    return
  on.value = false
  isOther.value = true
})
function press() {
  on.value = !on.value
  isOther.value = false
}
</script>

<template>
  <div class="max-w-3xl rounded-md border border-ask/40 bg-ask/[0.06] px-3 py-1.5 text-[13px]" :data-replace="skill.name">
    <button type="button" role="checkbox" :aria-checked="on" :disabled="!who" class="flex min-h-8 w-full items-center gap-2.5 rounded-sm text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11" @click="press"><Tick :on="on" /><span class="flex-1 [overflow-wrap:anywhere]">Replace my text of the skill {{ mine.name }}</span></button>
    <p class="pl-6.5 pb-1 leading-5 [overflow-wrap:anywhere]"><template v-if="who">{{ who }}</template><template v-else>{{ answer.problem?.message ?? 'Looking up who uses it' }}</template> Your version {{ mine.version }} stays in the history of the skill, and you can bring it back from there.</p>
    <p v-if="isOther" role="alert" class="pl-6.5 pb-1" data-other-agents>This changed while you looked at it, so say it again.</p>
  </div>
</template>
