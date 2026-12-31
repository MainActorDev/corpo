<script setup lang="ts">
import type { StepLine, TaskInfo } from '../../../../server/src/api-types.ts'
import { count, elapsed, modelOf, money, span } from '../../state/format'
import { amount } from '../../state/models'

/** What a task used against what it may use. During a model call the server counts the most that call can cost. */
defineProps<{ task: TaskInfo, step?: StepLine | null, model?: boolean, time?: boolean }>()
</script>

<template>
  <span v-if="model" class="[overflow-wrap:anywhere]">{{ modelOf(task) }}</span>
  <span v-if="time" data-field="time">{{ span(elapsed(task)) }} of {{ span(task.limit.ms) }}</span>
  <span data-field="tokens">{{ step?.usage?.reserved ? 'up to ' : '' }}{{ count(task.used.tokens) }} of {{ count(task.limit.tokens) }} tokens</span>
  <span data-field="money"><template v-if="amount(task.used.costMicros, task.used.measured, money) === 'not measured'">cost not measured</template><template v-else>{{ step?.usage?.reserved ? 'up to ' : '' }}{{ amount(task.used.costMicros, task.used.measured, money) }} of {{ money(task.limit.costMicros) }}</template></span>
</template>
