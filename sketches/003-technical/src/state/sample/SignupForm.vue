<script setup lang="ts">
import { ref, useTemplateRef } from 'vue'
import { check } from '../lib/email'
import { save } from '../lib/signup'

const email = ref('')
const problem = ref('')
const sending = ref(false)
const joined = ref(false)
const field = useTemplateRef('field')

async function join() {
  problem.value = check(email.value)
  if (problem.value)
    return field.value?.focus()

  sending.value = true
  const answer = await save(email.value.trim())
  sending.value = false

  if (answer.taken)
    problem.value = 'You are already on the list'
  else if (!answer.ok)
    problem.value = 'That did not work. Try again'
  else
    joined.value = true
}
</script>

<template>
  <p v-if="joined" role="status">You are on the list.</p>
  <form v-else novalidate @submit.prevent="join">
    <label for="email">Work email</label>
    <div class="row">
      <input
        id="email"
        ref="field"
        v-model="email"
        type="email"
        autocomplete="email"
        :aria-invalid="!!problem"
        aria-describedby="email-help"
      >
      <button :disabled="sending">Join</button>
    </div>
    <p id="email-help" role="status">
      {{ problem || 'One email when it is ready.' }}
    </p>
  </form>
</template>
