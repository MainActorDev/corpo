<script setup lang="ts">
import type { Skill, Wrong } from '../skills'
import { PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import Ask from '@web/parts/Ask.vue'
import Head from '@web/parts/Head.vue'
import { bytes, lines } from '@web/state/format'
import { useLeaving } from '@web/state/leaving'
import { computed, nextTick, reactive, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import { jumping, skillAt, skillsAt } from '../place'
import { draftOf, emptyDraft, mainText, nowOf, readForm, save, sizeOf, wrongIn, wrongPath } from '../skills'
import FileTabs from './FileTabs.vue'
import FormFields from './FormFields.vue'

/** Writes a new skill or changes one. The same form in both designs. */
const props = defineProps<{ skill?: Skill }>()
const router = useRouter()
const id = useId()
const d = reactive(props.skill ? draftOf(props.skill) : emptyDraft())
const from = JSON.stringify(d)
const over = ref(false)
const leaving = useLeaving(() => !over.value && !jumping.value && JSON.stringify(d) !== from, () => {})

const tab = ref(d.broken === null ? 'SKILL.md' : 'corpo.json')
const tabs = computed(() => ['SKILL.md', ...d.files.map(f => f.path), ...d.broken === null ? [] : ['corpo.json']])
const text = computed({
  get: () => tab.value === 'SKILL.md' ? d.body : tab.value === 'corpo.json' ? d.broken ?? '' : d.files.find(f => f.path === tab.value)?.text ?? '',
  set: v => {
    if (tab.value === 'SKILL.md') d.body = v
    else if (tab.value === 'corpo.json') d.broken = v
    else d.files.find(f => f.path === tab.value)!.text = v
  },
})
const size = computed(() => sizeOf(tab.value === 'SKILL.md' ? mainText(d.name, d) : text.value))
const read = computed(() => d.broken === null ? null : readForm(d.broken))

const adding = ref(false)
const path = ref('')
const pathWrong = ref('')
async function startFile() {
  adding.value = true
  path.value = pathWrong.value = ''
  await nextTick()
  document.querySelector<HTMLElement>('[data-new-file] input')?.focus()
}
function addFile() {
  pathWrong.value = wrongPath(path.value.trim(), d)
  if (pathWrong.value) return
  d.files.push({ path: path.value.trim(), text: '' })
  tab.value = path.value.trim()
  adding.value = false
}
function dropFile() {
  d.files.splice(d.files.findIndex(f => f.path === tab.value), 1)
  tab.value = 'SKILL.md'
}
function newForm() {
  d.broken = null
  tab.value = 'SKILL.md'
}

const wrong = ref<Wrong | null>(null)
watch(d, () => { wrong.value = null })
const marks = (at: string) => ({ 'aria-invalid': wrong.value?.at === at || undefined, 'aria-describedby': wrong.value?.at === at ? `${id}-wrong` : undefined })
async function submit() {
  const w = wrongIn(d, props.skill?.id ?? null)
  if (w) {
    if (w.at === 'body') tab.value = 'SKILL.md'
    if (w.at === 'broken') tab.value = 'corpo.json'
    wrong.value = w
    await nextTick()
    const field = w.at.startsWith('form-') ? `[data-setting="${w.at.slice(5)}"] input` : `[data-field="${['body', 'broken'].includes(w.at) ? 'text' : w.at}"] :is(input, textarea)`
    return document.querySelector<HTMLElement>(field)?.focus()
  }
  over.value = true
  await router.replace(skillAt(save(d, props.skill?.id ?? null).name))
}
function cancel() {
  over.value = true
  void router.replace(props.skill ? skillAt(props.skill.name) : skillsAt())
}
const block = 'px-4 pb-3'
const says = 'mt-1 text-[13px] text-bad'
</script>

<template>
  <div class="flex flex-col" data-editor>
    <form :id="`${id}-form`" novalidate class="@container min-h-0 flex-1 overflow-y-auto" :aria-label="skill ? `Change ${skill.name}` : 'Write a skill'" @submit.prevent="submit">
      <div class="grid @3xl:min-h-full @3xl:grid-cols-[minmax(0,1fr)_21rem] @6xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="pt-3">
          <div :class="block" data-field="name"><Label :for="`${id}-name`" class="text-[13px]">Name</Label><Input :id="`${id}-name`" v-model="d.name" class="mt-1.5 max-w-sm" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="tone-of-voice" v-bind="marks('name')" /><p v-if="wrong?.at === 'name'" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong.says }}</p><p class="mt-1 text-muted-foreground text-xs">Small letters, digits and dashes.</p></div>
          <div :class="block" data-field="description"><Label :for="`${id}-description`" class="text-[13px]">What it does, and when to use it</Label><Textarea :id="`${id}-description`" v-model="d.description" class="mt-1.5 min-h-14 resize-none md:text-[13px]" maxlength="1024" placeholder="How we sound in texts for customers. Use it when you write a page or a post." v-bind="marks('description')" @keydown.enter.prevent /><p v-if="wrong?.at === 'description'" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong.says }}</p><p class="mt-1 text-muted-foreground text-xs">Agents decide by this line whether they open the skill.</p></div>
          <div :class="block" data-field="text">
            <FileTabs v-model="tab" class="pb-1.5" :files="tabs"><Button v-if="!adding" type="button" size="sm" variant="ghost" class="text-muted-foreground" data-add-file @click="startFile"><PlusIcon class="size-3.5" />Add a file</Button></FileTabs>
            <div v-if="adding" class="pb-2" data-new-file>
              <div class="flex items-center gap-1.5"><Input v-model="path" class="max-w-xs font-mono text-xs" aria-label="Name of the new file" placeholder="examples.md" maxlength="120" autocomplete="off" autocapitalize="none" spellcheck="false" :aria-invalid="!!pathWrong || undefined" @keydown.enter.prevent="addFile" @keydown.esc="adding = false" /><Button type="button" size="sm" @click="addFile">Add</Button><Button type="button" size="sm" variant="ghost" @click="adding = false">Cancel</Button></div>
              <p v-if="pathWrong" role="alert" :class="says">{{ pathWrong }}</p>
            </div>
            <div class="overflow-hidden rounded-md border bg-card focus-within:border-foreground/40">
              <p class="data flex min-h-8 items-center gap-3 border-b px-3"><Label :for="`${id}-text`" class="flex-1 truncate font-normal text-xs">{{ tab }}</Label><span class="shrink-0 text-muted-foreground">{{ lines(text).length }} {{ lines(text).length === 1 ? 'line' : 'lines' }}, {{ bytes(size) }}<span class="max-sm:hidden"> of {{ tab === 'SKILL.md' ? '64 kB' : '1 MB in total' }}</span></span><Button v-if="d.files.some(f => f.path === tab)" type="button" size="sm" variant="ghost" class="-mr-2 font-sans text-muted-foreground" @click="dropFile">Remove file</Button></p>
              <Textarea :id="`${id}-text`" :key="tab" v-model="text" class="code max-h-[60vh] min-h-80 resize-none rounded-none border-0 bg-transparent! px-3 py-2 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-inset max-md:text-base md:text-xs" placeholder="Write it like a note to a new colleague." v-bind="marks(tab === 'corpo.json' ? 'broken' : 'body')" />
            </div>
            <p v-if="wrong && ['body', 'broken'].includes(wrong.at)" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong.says }}</p>
          </div>
        </div>
        <aside class="@3xl:border-l @max-3xl:border-t">
          <section v-if="read" class="pb-3" data-name="Settings form">
            <Head title="Settings" as="h3" />
            <p class="px-4 text-[13px]" role="status">{{ 'problem' in read ? read.problem : `corpo.json can be read again. It has ${read.form.length} ${read.form.length === 1 ? 'setting' : 'settings'}.` }}</p>
            <div v-if="'problem' in read" class="px-4 pt-2.5"><Button type="button" size="sm" variant="outline" data-new-form @click="newForm">Start an empty form</Button><p class="mt-1.5 text-muted-foreground text-xs">It takes the place of corpo.json when you save.</p></div>
          </section>
          <FormFields v-else v-model="d.form" :wrong="wrong" />
        </aside>
      </div>
    </form>
    <div class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t bg-background px-4 py-2.5" data-edit-bar><Button type="submit" :form="`${id}-form`">Save</Button><Button variant="ghost" @click="cancel">Cancel</Button><p class="min-w-48 flex-1 text-muted-foreground text-xs">{{ skill ? `Makes version ${nowOf(skill).nr + 1}. Tasks that have started keep the old one.` : 'No agent uses it until you switch it on.' }}</p></div>
    <Ask :open="leaving.asking.value" title="Leave without saving?" says="What you changed is not saved, and it is lost when you leave." yes="Leave" no="Stay here" harm @update:open="leaving.answer(false)" @yes="leaving.answer(true)" />
  </div>
</template>
