<script setup lang="ts">
import type { Dept, Role } from '../state'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import Head from '../parts/Head.vue'
import PluginMark from '../parts/PluginMark.vue'
import RoleMark from '../parts/RoleMark.vue'
import Segments from '../parts/Segments.vue'
import Stepper from '../parts/Stepper.vue'
import Tick from '../parts/Tick.vue'
import ToolCounts from '../parts/ToolCounts.vue'
import ToolRules from '../parts/ToolRules.vue'
import BackBar from '../shell/BackBar.vue'
import { depts, hire, installed, lines, model, plugin, roles, toolsWith } from '../state'

const router = useRouter()
const picked = ref(roles[0]!.look)
const f = reactive({ ...roles[0]!, plugins: [...roles[0]!.plugins] })
function choose(r: Role) {
  picked.value = r.look
  Object.assign(f, r, { plugins: r.plugins.filter(p => plugin(p)?.installed) })
}
const flip = (id: string) => f.plugins = f.plugins.includes(id) ? f.plugins.filter(p => p !== id) : [...f.plugins, id]
const own = computed(() => picked.value === 'custom')
const ready = computed(() => f.name.trim() && f.instructions.trim())
const groups = computed(() => toolsWith(f.plugins))
const file = computed(() => `agents/${f.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'new-agent'}.md`)
/** The top of the instructions file. It is written from the choices on this page. */
const top = computed(() => ['---', `name: ${f.name.trim() || '...'}`, `department: ${f.dept}`, `model: ${model.id}`, 'reasoning: medium', `limits: ${f.perTask} min a task, ${f.perDay} min a day`, '---'])
const count = computed(() => top.value.length + 1 + lines(f.instructions).length)
function approve() {
  const id = hire({ name: f.name.trim(), dept: f.dept as Dept, look: f.look, line: f.line || f.instructions.split(/[.\n]/)[0]! + '.', instructions: [...top.value, '', f.instructions.trim()].join('\n'), perTask: f.perTask, perDay: f.perDay, asks: ['Before it sends anything outside', 'Before it deletes a file'] }, f.plugins)
  router.push(`/company?joined=${id}`)
}
const pair = 'flex min-h-10 items-center justify-between gap-4 px-4 text-[13px] max-md:min-h-12'
</script>

<template>
  <main class="flex flex-col" data-name="Hire an agent">
    <BackBar title="Hire an agent" back="/company" back-name="Back to Company" />
    <div class="@container flex-1 overflow-y-auto">
      <div class="grid @3xl:grid-cols-[minmax(0,1fr)_24rem] @3xl:min-h-full @5xl:grid-cols-[16rem_minmax(0,1fr)_27rem]">
        <section class="@5xl:border-r @max-5xl:col-span-full @max-5xl:border-b" data-name="Role">
          <h2 class="flex min-h-11 items-center px-4 font-semibold text-sm">Who do you need?</h2>
          <div class="divide-y divide-border/60 border-t @max-5xl:grid @max-5xl:grid-cols-5 @max-5xl:divide-x @max-5xl:divide-y-0 @max-2xl:grid-cols-1 @max-2xl:divide-x-0 @max-2xl:divide-y">
            <button v-for="r in roles" :key="r.look" type="button" :aria-pressed="picked === r.look" :data-role="r.look" :class="['flex min-h-13 w-full items-center gap-3 px-4 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset @max-5xl:items-start @max-5xl:px-3', picked === r.look ? 'bg-foreground/[0.07]' : 'hover:bg-foreground/[0.035]']" @click="choose(r)">
              <RoleMark :agent="r.look" class="size-7" /><span class="flex-1"><span class="block font-medium text-[13px]">{{ r.name || 'Write your own' }}</span><span class="block text-muted-foreground text-xs leading-4 @max-5xl:hidden @max-2xl:block">{{ r.line || 'Start from an empty file.' }}</span></span>
            </button>
          </div>
        </section>

        <div class="flex flex-col">
          <section v-if="own" class="border-b px-4 py-3" data-name="Name"><label for="role" class="text-[13px]">Role name</label><Input id="role" v-model="f.name" class="mt-1.5 max-w-sm" placeholder="For example, Event Planner" /></section>
          <section class="p-4" data-name="Instructions">
            <div class="overflow-hidden rounded-md border bg-card focus-within:border-foreground/40">
              <p class="data flex min-h-8 items-center border-b px-3"><span class="flex-1 truncate">{{ file }}</span><span class="text-muted-foreground">{{ count }} lines</span></p>
              <pre class="code pt-1.5" aria-label="Top of the file, written from your choices"><span v-for="(l, i) in top" :key="i" class="flex"><span class="w-10 shrink-0 select-none pr-3 text-right text-muted-foreground">{{ i + 1 }}</span><span class="whitespace-pre-wrap text-muted-foreground"><template v-if="l.includes(': ')"><span class="font-medium text-foreground">{{ l.split(': ')[0] }}:</span> {{ l.split(': ').slice(1).join(': ') }}</template><template v-else>{{ l }}</template></span></span></pre>
              <Textarea id="job" v-model="f.instructions" class="code min-h-40 resize-none rounded-none border-0 bg-transparent! py-5 pr-4 pl-10 shadow-none field-sizing-content focus-visible:ring-0" aria-label="What it should do, and how" placeholder="Write it like a note to a new colleague." />
            </div>
            <p class="mt-2 text-muted-foreground text-xs">Click into the text to change it. The lines at the top follow your choices.</p>
          </section>
          <section class="border-t" data-name="Job">
            <div :class="[pair, 'max-md:flex-wrap max-md:py-1']"><span>Department</span><Segments v-model="(f.dept as Dept)" label="Department" :options="depts.map(d => [d, d] as const)" class="max-md:flex-wrap" /></div>
            <div :class="[pair, 'border-t border-border/60']"><span>Time for one task</span><Stepper v-model="f.perTask" label="Time for one task" /></div>
            <div :class="[pair, 'border-t border-border/60']"><span>Time for one day</span><Stepper v-model="f.perDay" label="Time for one day" :step="15" :min="15" /></div>
          </section>
          <section class="border-t" data-name="Plugins">
            <Head title="Plugins it may use" as="h3" :count="`${f.plugins.length} of ${installed.length}`" />
            <div class="grid border-t sm:grid-cols-2">
              <button v-for="p in installed" :key="p.id" type="button" role="checkbox" :aria-checked="f.plugins.includes(p.id)" class="flex min-h-10 items-center gap-2.5 border-border/60 border-b px-4 text-left text-[13px] outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:odd:border-r max-md:min-h-11" @click="flip(p.id)"><Tick :on="f.plugins.includes(p.id)" /><PluginMark :id="p.id" /><span class="shrink-0">{{ p.name }}</span><span class="truncate text-muted-foreground text-xs">{{ p.may }}</span></button>
            </div>
          </section>
        </div>

        <aside class="@3xl:border-l @5xl:border-l @max-3xl:border-t" data-name="Review" data-review>
          <div class="flex items-center gap-3 px-4 py-3"><RoleMark :agent="f.look" class="size-10" /><div class="flex-1"><h3 class="truncate font-semibold text-lg leading-6 tracking-tight">{{ f.name || 'Your new agent' }}</h3><p class="text-[13px] text-muted-foreground">Joins {{ f.dept }}</p></div><Button data-go="company-hired" :disabled="!ready" @click="approve">Approve and hire</Button></div>
          <p v-if="!ready" class="px-4 pb-3 text-muted-foreground text-xs">{{ f.name.trim() ? 'Write what it should do first.' : 'Give the role a name first.' }}</p>
          <dl class="data border-t py-1.5"><div v-for="[k, v] in [['model', `${model.id}, ${model.provider}`], ['context', `${model.context.toLocaleString('en-US')} tokens`], ['limits', `${f.perTask} min a task, ${f.perDay} min a day`]]" :key="k" class="flex min-h-7 items-center px-4"><dt class="w-24 text-muted-foreground">{{ k }}</dt><dd>{{ v }}</dd></div></dl>
          <div class="flex min-h-10 items-center border-t px-4"><h3 class="font-medium text-[13px]">Tools it will get</h3><ToolCounts :groups="groups" class="ml-auto" /></div>
          <ToolRules :groups="groups" still />
          <p class="border-t px-4 py-3 text-muted-foreground text-xs">You can change every permission on its profile. It never sees the value of a secret.</p>
        </aside>
      </div>
    </div>
  </main>
</template>
