<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, ref } from 'vue'
import KeyTest from '../../parts/KeyTest.vue'
import Head from '../../parts/Head.vue'
import CopyText from '../../parts/run/CopyText.vue'
import SettingRow from '../../parts/SettingRow.vue'
import StatusLabel from '../../parts/StatusLabel.vue'
import RoleMark from '../../parts/RoleMark.vue'
import { agents, connectModel, count, model, settings, settingsOf, stats, team, threadRuns } from '../../state'
import Page from './Page.vue'

const fixing = ref('')
const off = computed(() => settings.models.filter(m => m.state === 'off'))
const runs = computed(() => team.reduce((n, a) => n + threadRuns(a).length, 0))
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
  <Page title="AI models" note="Agents think with these. Keys stay on your server." :facts="[['Plan used', `${stats.plan}%`], ['Pauses at', `${settings.planStop}%`], ['Runs this week', String(runs)]]">
    <section v-for="m in off" :key="m.id" class="border-b bg-ask/[0.06] px-4 py-3" :data-name="`${m.name}, disconnected`">
      <div class="flex flex-wrap items-center gap-x-6 gap-y-3"><div class="min-w-60 flex-1"><h3 class="font-semibold text-sm">{{ m.name }} is disconnected</h3><p class="mt-0.5 text-[13px] text-muted-foreground">{{ m.problem }}</p></div><Button v-if="fixing !== m.id" @click="fixing = m.id">Add a new key</Button></div>
      <div v-if="fixing === m.id" class="mt-3 max-w-xl" :data-model="m.id" data-state="off"><KeyTest :provider="m.name" @works="key => { connectModel(m.id, key); fixing = '' }" /></div>
    </section>

    <section data-name="Providers">
      <Head title="Connections" as="h3" :count="settings.models.length" />
      <table class="rows border-b">
        <thead><tr><th>Model</th><th class="max-lg:hidden">Provider</th><th class="max-lg:hidden">Used for</th><th class="max-xl:hidden">Address</th><th class="max-lg:hidden">Key</th><th>State</th><th class="max-md:hidden">Last check</th><th class="w-32 max-md:hidden"><span class="sr-only">Test</span></th></tr></thead>
        <tbody><tr v-for="m in settings.models" :key="m.id" class="h-11" :data-model="m.id" :data-state="m.state">
          <td><CopyText :text="m.model" what="the model ID" /><span class="block text-muted-foreground text-xs lg:hidden">{{ m.name }}</span></td><td class="max-lg:hidden">{{ m.name }}</td><td class="text-muted-foreground max-lg:hidden">{{ m.use }}</td><td class="data text-muted-foreground max-xl:hidden">{{ m.address }}</td><td class="data text-muted-foreground max-lg:hidden">{{ m.key }}</td><td><StatusLabel role="status" :status="m.state" /></td>
          <td class="data text-muted-foreground max-md:hidden">{{ tested === m.id ? 'just now, 0.8 s' : m.checked }}</td>
          <td class="max-md:hidden"><Button v-if="m.state === 'ok'" size="sm" variant="outline" :disabled="testing === m.id" @click="test(m.id)">{{ testing === m.id ? 'Testing' : 'Test connection' }}</Button></td>
        </tr></tbody>
      </table>
    </section>

    <section data-name="Models by agent">
      <Head title="By agent" as="h3" note="Change them in the agent's file" />
      <table class="rows border-b">
        <thead><tr><th>Agent</th><th>Model</th><th class="max-md:hidden">Reasoning</th><th class="num max-md:hidden">Temperature</th><th class="num max-lg:hidden">Runs</th><th class="num max-lg:hidden">Tokens in</th><th class="num max-lg:hidden">Out</th></tr></thead>
        <tbody><tr v-for="a in team" :key="a"><td class="w-1/3"><span class="flex items-center gap-2.5"><RoleMark :agent="a" class="size-4.5" /><RouterLink :to="`/company/${a}`" class="open tap flex items-center">{{ agents[a]!.name }}</RouterLink></span></td><td class="data">{{ model.id }}</td><td class="data text-muted-foreground max-md:hidden">{{ settingsOf(a)[0]![1] }}</td><td class="num data text-muted-foreground max-md:hidden">{{ settingsOf(a)[1]![1] }}</td><td class="num data max-lg:hidden">{{ threadRuns(a).length }}</td><td class="num data max-lg:hidden">{{ count(threadRuns(a).reduce((n, r) => n + r.input, 0)) }}</td><td class="num data max-lg:hidden">{{ count(threadRuns(a).reduce((n, r) => n + r.output, 0)) }}</td></tr></tbody>
      </table>
    </section>

    <section data-name="Plan">
      <Head title="AI plan" as="h3" note="Z.ai, one plan for all agents" />
      <div class="border-t px-4 pt-3 pb-3"><div class="relative h-4 bg-foreground/10"><div class="h-full bg-foreground/60" :style="{ width: `${stats.plan}%` }" /><span class="absolute -top-1 h-6 w-0.5 bg-ask" :style="{ left: `${settings.planStop}%` }" /></div><div class="data mt-2 flex justify-between text-muted-foreground"><span>{{ stats.plan }}% used</span><span>agents pause at {{ settings.planStop }}%</span><span>resets Monday</span></div></div>
    </section>
    <section class="border-t" data-name="When it is full"><div class="divide-y divide-border/60 border-b"><SettingRow name="When the plan is full" note="Then the backup model takes over, if it is connected" /><SettingRow name="Change the pause" :value="`${settings.planStop}%`"><Button size="sm" variant="outline" v-to="'/settings/limits'">Open Limits</Button></SettingRow></div></section>
  </Page>
</template>
