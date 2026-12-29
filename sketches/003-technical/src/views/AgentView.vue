<script setup lang="ts">
import type { AgentId, Status, ThreadId } from '../state'
import { PencilIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, nextTick, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CodeBlock, CodeBlockFilename, CodeBlockHeader } from '../elements/code-block'
import { EnvironmentVariable, EnvironmentVariableName, EnvironmentVariables, EnvironmentVariablesContent } from '../elements/environment-variables'
import { FileTree, FileTreeFile, FileTreeFolder } from '../elements/file-tree'
import RoleMark from '../parts/RoleMark.vue'
import CopyText from '../parts/run/CopyText.vue'
import RunFacts from '../parts/run/RunFacts.vue'
import StepRow from '../parts/run/StepRow.vue'
import RunId from '../parts/run/RunId.vue'
import StatusLabel from '../parts/StatusLabel.vue'
import Stepper from '../parts/Stepper.vue'
import ToolCounts from '../parts/ToolCounts.vue'
import ToolRules from '../parts/ToolRules.vue'
import BackBar from '../shell/BackBar.vue'
import { agentNow, agents, count, editAgent, environment, lines, model, pastRuns, run, setPermission, settingsOf, span, startedAt, stepsFor, threadRuns, threads, toolGroups } from '../state'

const props = defineProps<{ agent: string }>()
const router = useRouter()
const id = computed<AgentId>(() => props.agent in agents && props.agent !== 'coordinator' ? props.agent : 'researcher')
const a = computed(() => agents[id.value]!)
const slug = computed(() => a.value.name.toLowerCase().replaceAll(' ', '-'))
const now = computed(() => agentNow(id.value))
const thread = computed(() => now.value.thread && threads[now.value.thread])
const active = computed(() => thread.value && thread.value.status !== 'waiting' ? thread.value : undefined)

interface Row { id: string, task: string, status: Status | 'failed', when: string, seconds: number, input: number, output: number, calls: number, thread?: ThreadId }
const week = computed(() => threadRuns(id.value))
const rows = computed<Row[]>(() => [
  ...week.value.map(r => ({ ...r, task: r.title, when: startedAt(r.thread) })),
  ...pastRuns(id.value).map(r => ({ ...r, status: r.state })),
])
const total = computed(() => ({ runs: week.value.length, seconds: week.value.reduce((n, r) => n + r.seconds, 0), tokens: week.value.reduce((n, r) => n + r.input + r.output, 0) }))

const tail = computed(() => active.value ? stepsFor(active.value.id).slice(active.value.id === 'form' ? -4 : -6) : [])
const opened = reactive<Record<string, boolean>>({})

const editing = ref(false)
const draft = ref('')
const box = ref<HTMLElement | null>(null)
function edit() {
  draft.value = a.value.instructions
  editing.value = true
  nextTick(() => box.value?.querySelector('textarea')?.focus())
}
function save() {
  editAgent(id.value, { instructions: draft.value.trim() }, 'the instructions')
  editing.value = false
}

const groups = computed(() => toolGroups(id.value))
const env = computed(() => environment[id.value] ?? [{ name: 'ZAI_API_KEY', secret: true }])

const head = 'flex h-9 items-center gap-2 px-4 max-md:h-11'
const h3 = 'font-medium text-[13px]'
const pair = 'flex min-h-7 items-center justify-between gap-4 px-4 max-md:min-h-11'
const fact = 'grid min-h-6.5 grid-cols-[6.75rem_1fr] items-center gap-3 px-4 max-md:min-h-11'
</script>

<template>
  <main class="flex flex-col" data-name="Agent profile">
    <BackBar :title="a.name" back="/company" back-name="Back to Company" />
    <div class="@container flex-1 overflow-y-auto">
      <header class="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3">
        <RoleMark :agent="id" class="size-10" />
        <div class="min-w-56 flex-1">
          <h2 class="font-semibold text-lg leading-6 tracking-tight">{{ a.name }}</h2>
          <p class="text-[13px] text-muted-foreground leading-5">{{ a.line }}</p>
        </div>
        <dl class="flex items-stretch divide-x max-md:order-last max-md:w-full" aria-label="This week">
          <div v-for="[k, v] in [['Runs this week', String(total.runs)], ['Time', span(total.seconds)], ['Tokens', count(total.tokens)]]" :key="k" class="px-4 first:pl-0 max-md:flex-1"><dt class="text-muted-foreground text-xs">{{ k }}</dt><dd class="data font-medium text-[15px]!">{{ v }}</dd></div>
        </dl>
        <Button size="sm" v-to="'/projects/landing'">Give it a task</Button>
      </header>

      <div class="grid @4xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="@4xl:border-r">
          <section data-name="Current work">
            <div :class="head"><h3 :class="[h3, 'truncate']">{{ thread ? thread.title : 'Free for work' }}</h3><StatusLabel :status="now.status" /><Button v-if="thread" size="sm" variant="ghost" class="-mr-2 ml-auto h-7 px-2 text-[13px]" v-to="`/projects/landing/${thread.id}`">Open thread</Button></div>
            <template v-if="active">
              <RunFacts :thread="active" ids class="border-t" />
              <div class="divide-y divide-border/60" data-live-run><StepRow v-for="s in tail" :key="s.id" :step="s" :thread="active" short :open="opened[s.id] ?? s.state === 'running'" @update:open="v => opened[s.id] = v" /></div>
            </template>
            <p v-else class="px-4 pb-3 text-[13px] text-muted-foreground">{{ thread ? thread.waitsFor : 'Name it with @ in a project chat and say what you need.' }}</p>
          </section>

          <section class="border-t" data-name="Recent runs">
            <div :class="head"><h3 :class="h3">Recent runs</h3><span class="data text-muted-foreground">{{ rows.length }}</span></div>
            <div class="overflow-x-auto" role="region" aria-label="Recent runs" tabindex="0">
              <table class="rows data min-w-[46rem]">
                <thead><tr><th>Run</th><th>Task</th><th>State</th><th>Started</th><th class="num">Time</th><th class="num">Tokens in</th><th class="num">Out</th><th class="num">Calls</th></tr></thead>
                <tbody>
                  <tr v-for="r in rows" :key="r.id" class="max-md:h-11">
                    <td><RunId v-if="r.thread" :thread="r.thread" /><CopyText v-else :text="r.id" what="the run ID" /></td>
                    <td class="max-w-64 font-sans text-[13px]"><RouterLink v-if="r.thread" :to="`/projects/landing/${r.thread}`" class="open tap flex items-center truncate">{{ r.task }}</RouterLink><span v-else class="block truncate">{{ r.task }}</span></td>
                    <td><StatusLabel :status="r.status" class="font-sans" /></td>
                    <td class="text-muted-foreground">{{ r.when }}</td>
                    <td class="num">{{ span(r.seconds) }}</td><td class="num">{{ count(r.input) }}</td><td class="num">{{ count(r.output) }}</td><td class="num">{{ r.calls }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section ref="box" class="border-t p-4" data-name="Instructions" data-instructions>
            <CodeBlock :code="editing ? '' : a.instructions" language="md" :class="editing ? '[&>[role=region]]:hidden' : '[&_pre]:w-full [&_.whitespace-pre]:whitespace-pre-wrap'">
              <CodeBlockHeader class="min-h-9 border-b bg-transparent py-0 pr-1"><CodeBlockFilename class="data truncate text-foreground">agents/{{ slug }}.md</CodeBlockFilename><span class="data flex shrink-0 items-center gap-1"><span class="mr-1">{{ lines(a.instructions).length }} lines</span><template v-if="!editing"><CopyText icon :text="a.instructions" what="the instructions" /><Button size="sm" variant="ghost" class="h-7 px-2 font-sans text-[13px]" @click="edit"><PencilIcon class="size-3.5" />Edit</Button></template></span></CodeBlockHeader>
              <div v-if="editing" class="p-2">
                <Textarea v-model="draft" class="code min-h-96 rounded-sm" aria-label="Instructions" />
                <div class="mt-2 flex gap-2"><Button size="sm" :disabled="!draft.trim()" @click="save">Save</Button><Button size="sm" variant="ghost" @click="editing = false">Cancel</Button></div>
              </div>
            </CodeBlock>
          </section>
        </div>

        <aside class="divide-y max-@4xl:border-t">
          <section class="pb-2" data-name="Model">
            <div :class="head"><h3 :class="h3">Model</h3></div>
            <dl class="data">
              <div :class="fact"><dt class="text-muted-foreground">model</dt><dd><CopyText :text="model.id" what="the model name" /><span class="ml-2 text-muted-foreground">{{ model.provider }}</span></dd></div>
              <div v-for="[k, v] in settingsOf(id)" :key="k" :class="fact"><dt class="text-muted-foreground">{{ k }}</dt><dd>{{ v }}</dd></div>
              <div :class="fact"><dt class="text-muted-foreground">context</dt><dd>{{ model.context.toLocaleString('en-US') }} tokens</dd></div>
            </dl>
          </section>

          <section class="pb-2" data-name="Tools" data-agent-tools>
            <div :class="head"><h3 :class="h3">Tools</h3><ToolCounts :groups="groups" class="ml-auto" /></div>
            <ToolRules :groups="groups" @set="(r, to) => setPermission(id, r, to)" />
          </section>

          <section class="pb-2" data-name="Limits">
            <div :class="head"><h3 :class="h3">Limits</h3></div>
            <div :class="[pair, 'min-h-9']"><span class="text-[13px]">Time for one task</span><Stepper label="Time for one task" :model-value="a.perTask" @update:model-value="v => editAgent(id, { perTask: v }, 'the task limit')" /></div>
            <div :class="[pair, 'min-h-9']"><span class="text-[13px]">Time for one day</span><Stepper label="Time for one day" :step="15" :min="15" :model-value="a.perDay" @update:model-value="v => editAgent(id, { perDay: v }, 'the day limit')" /></div>
          </section>

          <section v-if="id === 'engineer'" class="pb-3" data-name="Working folder">
            <div :class="head"><h3 :class="h3">Working folder</h3><span class="data ml-auto text-muted-foreground"><CopyText :text="run.branch" what="the branch" /></span></div>
            <FileTree class="px-2.5" :default-expanded="new Set(['src', 'src/components', 'src/lib'])">
              <FileTreeFolder path="docs" name="docs"><FileTreeFile v-for="n in ['audience.md', 'comparison.md', 'faq.md', 'sections.md']" :key="n" :path="`docs/${n}`" :name="n" /></FileTreeFolder>
              <FileTreeFolder path="e2e" name="e2e"><FileTreeFile path="e2e/signup.spec.ts" name="signup.spec.ts" /></FileTreeFolder>
              <FileTreeFolder path="src" name="src"><FileTreeFolder path="src/components" name="components"><FileTreeFile path="src/components/SignupForm.vue" name="SignupForm.vue" /></FileTreeFolder><FileTreeFolder path="src/lib" name="lib"><FileTreeFile path="src/lib/email.ts" name="email.ts" /><FileTreeFile path="src/lib/signup.ts" name="signup.ts" /></FileTreeFolder><FileTreeFile path="src/main.ts" name="main.ts" /></FileTreeFolder>
              <FileTreeFolder path="test" name="test"><FileTreeFile path="test/SignupForm.test.ts" name="SignupForm.test.ts" /><FileTreeFile path="test/email.test.ts" name="email.test.ts" /></FileTreeFolder>
            </FileTree>
          </section>

          <section class="pb-2" data-name="Environment">
            <div :class="head"><h3 :class="h3">Environment</h3><span class="ml-auto text-muted-foreground text-xs">Values stay on the server</span></div>
            <EnvironmentVariables><EnvironmentVariablesContent class="divide-y-0"><EnvironmentVariable v-for="v in env" :key="v.name" :name="v.name" state="set" class="min-h-7 px-4"><EnvironmentVariableName /><span class="data text-muted-foreground">{{ v.secret ? 'secret, set' : 'set' }}</span></EnvironmentVariable></EnvironmentVariablesContent></EnvironmentVariables>
          </section>
        </aside>
      </div>
    </div>
  </main>
</template>
