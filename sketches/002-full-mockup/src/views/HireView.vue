<script setup lang="ts">
import type { Dept, Role } from '../state'
import { CheckIcon, PencilLineIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import AgentPortrait from '../parts/AgentPortrait.vue'
import { looks } from '../parts/looks'
import PluginMark from '../parts/PluginMark.vue'
import Stepper from '../parts/Stepper.vue'
import BackBar from '../shell/BackBar.vue'
import { depts, hire, installed, plugin, roles } from '../state'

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
function approve() {
  const id = hire({ name: f.name.trim(), dept: f.dept as Dept, look: f.look, line: f.line || f.instructions.split(/[.\n]/)[0]! + '.', instructions: f.instructions.trim(), perTask: f.perTask, perDay: f.perDay, asks: ['Before it sends anything outside', 'Before it deletes a file'] }, f.plugins)
  router.push(`/company?joined=${id}`)
}
const pill = 'tap inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm outline-none ring-1 transition-colors focus-visible:ring-[3px] focus-visible:ring-ring'
</script>

<template>
  <main class="flex flex-col" data-name="Hire an agent">
    <BackBar title="Hire an agent" back="/company" back-name="Back to Company" />
    <div class="flex-1 overflow-y-auto">
      <div class="mx-auto grid max-w-[80rem] gap-x-16 gap-y-10 px-4 pt-7 pb-16 md:px-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div class="space-y-10">
          <section data-name="Role">
            <h2 class="font-semibold text-3xl tracking-tight">Who do you need?</h2>
            <div class="mt-6 grid grid-cols-5 gap-3 max-sm:grid-cols-3">
              <button v-for="r in roles" :key="r.look" type="button" :aria-pressed="picked === r.look" :data-role="r.look" class="group/role text-left outline-none" @click="choose(r)">
                <span :class="['relative flex h-36 items-end justify-center overflow-hidden rounded-xl transition-all group-focus-visible/role:ring-[3px] group-focus-visible/role:ring-ring max-sm:h-28', picked === r.look ? 'ring-[3px] ring-foreground ring-offset-2 ring-offset-background' : 'opacity-75 group-hover/role:opacity-100']" :style="{ background: looks[r.look]!.bg }"><AgentPortrait :agent="r.look" bust class="h-auto w-[104%] max-w-44 shrink-0" /></span>
                <span :class="['mt-2.5 flex items-center gap-1.5 text-sm', picked === r.look ? 'font-semibold' : 'text-muted-foreground']"><PencilLineIcon v-if="r.look === 'custom'" class="size-4" />{{ r.name || 'Write your own' }}</span>
              </button>
            </div>
          </section>

          <section class="grid gap-5" data-name="Job">
            <div v-if="own" class="max-w-sm"><Label for="role">Role name</Label><Input id="role" v-model="f.name" class="mt-2 h-10" placeholder="For example, Event Planner" /></div>
            <div><Label for="job">What it should do, and how</Label><Textarea id="job" v-model="f.instructions" class="mt-2 min-h-32 leading-relaxed" placeholder="Write it like a note to a new colleague." /></div>
            <div role="group" aria-label="Department"><p class="font-medium text-sm">Department</p><div class="mt-2.5 flex flex-wrap gap-2"><button v-for="d in depts" :key="d" type="button" :aria-pressed="f.dept === d" :class="[pill, f.dept === d ? 'bg-foreground font-medium text-background ring-foreground' : 'ring-border hover:bg-accent']" @click="f.dept = d">{{ d }}</button></div></div>
          </section>

          <section data-name="Plugins">
            <p class="font-medium text-sm">Plugins it may use</p>
            <div class="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2">
              <button v-for="p in installed" :key="p.id" type="button" role="checkbox" :aria-checked="f.plugins.includes(p.id)" class="flex min-h-14 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" @click="flip(p.id)">
                <PluginMark :id="p.id" :class="['size-9 transition-opacity', !f.plugins.includes(p.id) && 'opacity-45']" /><span class="flex-1"><span class="block font-medium text-sm">{{ p.name }}</span><span class="block text-muted-foreground text-xs">{{ p.may }}</span></span>
                <span :class="['flex size-5 items-center justify-center rounded border', f.plugins.includes(p.id) ? 'border-foreground bg-foreground text-background' : 'border-foreground/30']"><CheckIcon v-if="f.plugins.includes(p.id)" class="size-3.5" :stroke-width="3" /></span>
              </button>
            </div>
          </section>

          <section class="flex flex-wrap gap-x-12 gap-y-5" data-name="Limits">
            <div><p class="font-medium text-sm">Time for one task</p><Stepper v-model="f.perTask" label="Time for one task" class="mt-2.5" /></div>
            <div><p class="font-medium text-sm">Time for one day</p><Stepper v-model="f.perDay" label="Time for one day" :step="15" :min="15" class="mt-2.5" /></div>
          </section>
        </div>

        <aside data-name="Review">
          <div class="sticky top-7 overflow-hidden rounded-2xl bg-muted" data-review>
            <div class="flex h-60 items-end justify-center overflow-hidden" :style="{ background: looks[f.look]!.bg }"><AgentPortrait :agent="f.look" bust class="size-60" /></div>
            <div class="p-5">
              <h3 class="text-balance font-semibold text-2xl leading-tight tracking-tight">{{ f.name || 'Your new agent' }}</h3>
              <p class="mt-1 text-muted-foreground">Joins {{ f.dept }}</p>
              <dl class="mt-5 space-y-3 text-sm">
                <div class="flex items-center gap-3"><dt class="w-20 text-muted-foreground">May use</dt><dd class="flex flex-1 flex-wrap gap-1"><PluginMark v-for="p in f.plugins" :key="p" :id="p" class="size-7" /><span v-if="!f.plugins.length">No plugins</span></dd></div>
                <div class="flex gap-3"><dt class="w-20 text-muted-foreground">Works</dt><dd class="flex-1 tabular-nums">{{ f.perTask }} min for a task, {{ f.perDay }} min a day</dd></div>
                <div class="flex gap-3"><dt class="w-20 text-muted-foreground">Asks you</dt><dd class="flex-1">Before it sends or deletes anything</dd></div>
              </dl>
              <Button size="lg" class="mt-6 h-11 w-full" data-go="company-hired" :disabled="!ready" @click="approve">Approve and hire</Button>
              <p v-if="!ready" class="mt-2 text-center text-muted-foreground text-xs">{{ f.name.trim() ? 'Write what it should do first' : 'Give the role a name first' }}</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  </main>
</template>
