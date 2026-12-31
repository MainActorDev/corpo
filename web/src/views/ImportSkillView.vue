<script setup lang="ts">
import type { CheckSkillAnswer } from '../../../server/src/api-types.ts'
import type { Chosen } from '../state/skills'
import { useTitle } from '@vueuse/core'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ImportCheck from '../parts/skill/ImportCheck.vue'
import ImportChoose from '../parts/skill/ImportChoose.vue'
import BackBar from '../shell/BackBar.vue'
import { post, problemOf } from '../state/api'
import { readChosen, TOO_LARGE } from '../state/skills'

/** Choose, then read all of it, then save. What was chosen is only here in memory, so after a reload it is chosen again. */
useTitle('Import a skill - Corpo')
const HERE = '/company/skills/import'
const route = useRoute()
const router = useRouter()
const checked = shallowRef<{ chosen: Chosen, got: CheckSkillAnswer } | null>(null)
const busy = ref(false)
const says = ref('')
const reading = computed(() => route.query.check === '1' && checked.value !== null)
watch(() => route.query.check, async check => {
  if (check === '1' && !checked.value)
    return void router.replace(HERE)
  if (check === '1')
    return
  checked.value = null
  await nextTick()
  if (document.activeElement === document.body)
    document.querySelector<HTMLElement>('[data-take]')?.focus()
}, { immediate: true, flush: 'post' })

async function check(chosen: Chosen) {
  try {
    checked.value = { chosen, got: await post<CheckSkillAnswer>('/api/skills/check', { files: chosen.files }) }
    return true
  }
  catch (e) {
    const { code, message } = problemOf(e)
    says.value = code === 'too_large' ? TOO_LARGE : message
    return false
  }
}
async function take(files: File[]) {
  busy.value = true
  says.value = ''
  try {
    const chosen = await readChosen(files).catch(() => 'The files could not be read. Choose them again.')
    if (typeof chosen === 'string')
      says.value = chosen
    else if (await check(chosen))
      await router.push(`${HERE}?check=1`)
  }
  finally { busy.value = false }
}
/** The skill with this name was changed since the check. */
async function again() {
  busy.value = true
  if (!await check(checked.value!.chosen))
    await router.replace(HERE)
  busy.value = false
}
</script>

<template>
  <main class="flex flex-col">
    <BackBar :title="reading ? 'Read it before you save' : 'Import a skill'" :back="reading ? HERE : '/company/skills'" :back-name="reading ? 'Choose something else' : 'Back to the skills'" />
    <ImportCheck v-if="reading" :got="checked!.got" :chosen="checked!.chosen" :checking="busy" class="min-h-0 flex-1" @check="again" />
    <ImportChoose v-else class="min-h-0 flex-1" :busy="busy" :says="says" @take="take" />
  </main>
</template>
