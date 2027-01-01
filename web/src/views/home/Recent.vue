<script setup lang="ts">
import type { HomeAnswer } from '../../../../server/src/api-types.ts'
import RoleMark from '../../parts/RoleMark.vue'
import { past } from '../../state/format'
import Card from './Card.vue'

defineProps<{ d: HomeAnswer }>()
</script>

<template>
  <Card id="recent" title="Recently finished">
    <template #link><span v-if="d.recent.total > d.recent.list.length" class="text-muted-foreground text-xs">newest <span data-n="recent.shown">{{ d.recent.list.length }}</span> of <span data-n="recent.total">{{ d.recent.total }}</span></span></template>
    <table class="rows">
      <thead><tr><th>Task</th><th class="@max-md:hidden">File</th><th class="num">Finished</th></tr></thead>
      <tbody>
        <tr v-for="t in d.recent.list" :key="t.id" class="h-13" :data-row="`recent.${t.id}`">
          <td class="w-full max-w-0 @md:w-3/5"><RouterLink :to="`/projects/${t.project.id}/${t.id}`" class="open tap flex items-center font-medium"><span class="name">{{ t.title }}</span></RouterLink><span class="flex items-center gap-1.5 text-muted-foreground text-xs"><RoleMark :name="t.task.agent.name" class="size-4" /><span class="truncate @md:shrink-0 @md:max-w-1/2">{{ t.task.agent.name }}</span><RouterLink :to="`/projects/${t.project.id}`" class="open tap flex items-center @max-md:hidden"><span class="truncate">{{ t.project.name }}</span></RouterLink></span></td>
          <td class="w-2/5 max-w-0 @max-md:hidden"><RouterLink v-if="t.file" :to="`/projects/${t.project.id}/${t.id}?file=${t.file.versionId}`" class="open data flex" :title="t.file.path"><span class="truncate">{{ t.file.path.split('/').at(-1) }}</span></RouterLink></td>
          <td class="num data text-muted-foreground" :data-n="`recent.${t.id}.at`">{{ past(t.task.updatedAt) }}</td>
        </tr>
      </tbody>
    </table>
  </Card>
</template>
