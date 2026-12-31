<script setup lang="ts">
import type { CheckSkillAnswer, SkillDetail } from '../../../../server/src/api-types.ts'
import { PlusIcon } from '@lucide/vue'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { Input } from '@repo/shadcn-vue/components/ui/input'
import { Label } from '@repo/shadcn-vue/components/ui/label'
import { Textarea } from '@repo/shadcn-vue/components/ui/textarea'
import { useDebounceFn } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { post } from '../../state/api'
import { bytes } from '../../state/format'
import { useSkillDraft } from '../../state/skill-draft'
import { asField, fromField, linesWord, sizeOf, wrongPath } from '../../state/skills'
import Ask from '../Ask.vue'
import Failed from '../Failed.vue'
import Head from '../Head.vue'
import Pick from '../Pick.vue'
import { useCopy } from '../run/copy'
import FileTabs from './FileTabs.vue'
import SettingFields from './SettingFields.vue'

/** Writes a new skill or changes one. */
const props = defineProps<{ skill?: SkillDetail }>()
const emit = defineEmits<{ reload: [] }>()
const id = useId()
const box = ref<HTMLElement | null>(null)
const focusOn = (what: string) => void nextTick(() => box.value?.querySelector<HTMLElement>(what)?.focus())
const edit = useSkillDraft(() => props.skill, () => emit('reload'), at => {
  if (at === 'body')
    tab.value = 'SKILL.md'
  focusOn(at.startsWith('setting-') ? `[data-setting="${at.slice(8)}"] input` : `[data-field="${at === 'body' ? 'text' : at}"] :is(input, textarea)`)
})
const { kept, wrong, saving, problem, conflict, leaving, tooFull } = edit
const { copied, copy } = useCopy()
const d = computed(() => kept.value.now)
const from = computed(() => kept.value.from)

const tab = ref(d.value.broken === null ? 'SKILL.md' : 'corpo.json')
const tabs = computed(() => ['SKILL.md', ...d.value.files.map(f => f.path), ...d.value.broken === null ? [] : ['corpo.json']])
// The newest version may not have this file.
watch(tabs, all => { if (!all.includes(tab.value)) tab.value = 'SKILL.md' })
const pick = (x: typeof d.value) => tab.value === 'SKILL.md' ? x.body : tab.value === 'corpo.json' ? x.broken ?? undefined : x.files.find(f => f.path === tab.value)?.text
/** The text of the open file as the field shows it. What the owner did not change stays as the server gave it, with its CRLF. */
const text = computed({
  get: () => asField(pick(d.value) ?? ''),
  set: typed => {
    const v = fromField(typed, pick(from.value))
    if (tab.value === 'SKILL.md')
      d.value.body = v
    else if (tab.value === 'corpo.json')
      d.value.broken = v
    else d.value.files.find(f => f.path === tab.value)!.text = v
  },
})
/** SKILL.md has a head that is not in the field. Of a saved skill it is what the file has more than the text. */
const head = computed(() => {
  const main = props.skill?.allFiles[0]
  const [now, was] = [d.value, props.skill]
  return main && was ? main.size - sizeOf(was.body) + sizeOf(now.name + now.description) - sizeOf(was.name + was.description) : sizeOf(`---\nname: ${now.name}\ndescription: ${now.description}\n---\n\n`)
})
const size = computed(() => sizeOf(pick(d.value) ?? '') + (tab.value === 'SKILL.md' ? head.value : 0))

/** Whether corpo.json can be read as it is typed. The server says it, because it also decides at the save. */
const read = shallowRef<{ problem: string } | { settings: number } | null>(props.skill?.problem ? { problem: props.skill.problem } : null)
const check = useDebounceFn(async () => {
  const typed = d.value.broken
  if (typed === null)
    return
  const main = '---\nname: x\ndescription: x\n---\nx'
  // Without an answer the last words stay. Nothing is lost by that.
  const got = await post<CheckSkillAnswer>('/api/skills/check', { files: [{ path: 'SKILL.md', size: main.length, text: main }, { path: 'corpo.json', size: sizeOf(typed), text: typed }] }).catch(() => null)
  if (got && typed === d.value.broken)
    read.value = got.problems[0] ? { problem: got.problems[0].text } : { settings: got.skill?.settings.length ?? 0 }
}, 300)
watch(() => d.value.broken, check, { immediate: true })

const adding = ref(false)
const path = ref('')
const pathWrong = ref('')
function startFile() {
  adding.value = true
  path.value = pathWrong.value = ''
  focusOn('[data-new-file] input')
}
function stopFile() {
  adding.value = false
  focusOn('[data-add-file]')
}
function addFile() {
  const name = path.value.trim()
  pathWrong.value = wrongPath(name, d.value)
  if (pathWrong.value)
    return focusOn('[data-new-file] input')
  d.value.files.push({ path: name, text: '' })
  tab.value = name
  adding.value = false
  focusOn('[data-field=text] textarea')
}
function dropFile() {
  d.value.files.splice(d.value.files.findIndex(f => f.path === tab.value), 1)
  tab.value = 'SKILL.md'
  focusOn('[data-field=text] textarea')
}
function newForm() {
  d.value.broken = null
  tab.value = 'SKILL.md'
  focusOn('[data-add-setting]')
}
onMounted(() => focusOn(d.value.broken === null ? '[data-field=name] input' : '[data-field=text] textarea'))

const marks = (at: string) => ({ 'aria-invalid': wrong.value?.at === at || undefined, 'aria-describedby': wrong.value?.at === at ? `${id}-wrong` : undefined })
const block = 'px-4 pb-3'
const says = 'mt-1 text-[13px] text-bad'
</script>

<template>
  <div ref="box" class="flex flex-col" data-editor>
    <form :id="`${id}-form`" novalidate :inert="saving" class="@container min-h-0 flex-1 overflow-y-auto" :aria-label="skill ? `Change ${skill.name}` : 'Write a skill'" @submit.prevent="edit.save">
      <div class="grid @3xl:min-h-full @3xl:grid-cols-[minmax(0,1fr)_21rem] @6xl:grid-cols-[minmax(0,1fr)_27rem]">
        <div class="pt-3">
          <div :class="block" data-field="name"><Label :for="`${id}-name`" class="text-[13px]">Name</Label><Input :id="`${id}-name`" v-model="d.name" class="mt-1.5 max-w-sm" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="tone-of-voice" v-bind="marks('name')" /><p v-if="wrong?.at === 'name'" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong.says }}</p><p class="mt-1 text-muted-foreground text-xs">Small letters, digits and dashes.</p></div>
          <div :class="block" data-field="description"><Label :for="`${id}-description`" class="text-[13px]">What it does, and when to use it</Label><Textarea :id="`${id}-description`" v-model="d.description" class="mt-1.5 min-h-14 resize-none md:text-[13px]" maxlength="1024" placeholder="How we sound in texts for customers. Use it when you write a page or a post." v-bind="marks('description')" @keydown.enter.prevent /><p v-if="wrong?.at === 'description'" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong.says }}</p><p class="mt-1 text-muted-foreground text-xs">Agents decide by this line whether they open the skill.</p></div>
          <div :class="block" data-field="text">
            <!-- A long row of files would push the text away. -->
            <div v-if="tabs.length > 12" class="flex items-center gap-1.5 pb-1.5"><span class="max-w-sm flex-1"><Pick v-model="tab" label="File" :options="tabs.map(f => [f, f] as const)" /></span><Button v-if="!adding" type="button" size="sm" variant="ghost" class="text-muted-foreground" data-add-file @click="startFile"><PlusIcon class="size-3.5" />Add a file</Button></div>
            <FileTabs v-else v-model="tab" class="pb-1.5" :files="tabs"><Button v-if="!adding" type="button" size="sm" variant="ghost" class="text-muted-foreground" data-add-file @click="startFile"><PlusIcon class="size-3.5" />Add a file</Button></FileTabs>
            <div v-if="adding" class="pb-2" data-new-file>
              <div class="flex items-center gap-1.5"><Input v-model="path" class="max-w-xs font-mono text-xs" aria-label="Name of the new file" placeholder="examples.md" maxlength="200" autocomplete="off" autocapitalize="none" spellcheck="false" :aria-invalid="!!pathWrong || undefined" @keydown.enter.prevent="addFile" @keydown.esc="stopFile" /><Button type="button" size="sm" @click="addFile">Add</Button><Button type="button" size="sm" variant="ghost" @click="stopFile">Cancel</Button></div>
              <p v-if="pathWrong" role="alert" :class="says">{{ pathWrong }}</p>
            </div>
            <div class="overflow-hidden rounded-md border bg-card focus-within:border-foreground/40">
              <p class="data flex min-h-8 items-center gap-3 border-b px-3"><Label :for="`${id}-text`" class="flex-1 truncate font-normal text-xs">{{ tab }}</Label><span class="shrink-0 text-muted-foreground">{{ linesWord(text) }}, {{ bytes(size) }}<span class="max-sm:hidden"> of {{ tab === 'SKILL.md' ? '64 kB' : '1 MB in total' }}</span></span><Button v-if="d.files.some(f => f.path === tab)" type="button" size="sm" variant="ghost" class="-mr-2 font-sans text-muted-foreground" @click="dropFile">Remove file</Button></p>
              <Textarea :id="`${id}-text`" :key="tab" v-model="text" class="code max-h-[60vh] min-h-80 resize-none rounded-none border-0 bg-transparent! px-3 py-2 text-xs shadow-none focus-visible:ring-2 focus-visible:ring-inset max-md:text-base md:text-xs" placeholder="Write it like a note to a new colleague." v-bind="marks('body')" />
            </div>
            <p v-if="wrong?.at === 'body'" :id="`${id}-wrong`" role="alert" :class="says">{{ wrong.says }}</p>
          </div>
        </div>
        <aside class="@3xl:border-l @max-3xl:border-t">
          <section v-if="d.broken !== null" class="pb-3" data-name="Settings form">
            <Head title="Settings" as="h3" />
            <p v-if="read" class="px-4 text-[13px] [overflow-wrap:anywhere]" role="status" data-read>{{ 'problem' in read ? `${read.problem} You can save it like this. Agents then get the text, but no settings.` : `corpo.json can be read again. It has ${read.settings} ${read.settings === 1 ? 'setting' : 'settings'}.` }}</p>
            <div v-if="read && 'problem' in read" class="px-4 pt-2.5"><Button type="button" size="sm" variant="outline" data-new-form @click="newForm">Start an empty form</Button><p class="mt-1.5 text-muted-foreground text-xs">It takes the place of corpo.json when you save.</p></div>
          </section>
          <SettingFields v-else :key="kept.basedOn" v-model="d.settings" :wrong="wrong" />
        </aside>
      </div>
    </form>
    <div class="shrink-0 space-y-2 border-t bg-background px-4 py-2.5" data-edit-bar>
      <div v-if="conflict" role="alert" class="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]" data-conflict><p class="min-w-56 flex-1"><span class="font-medium text-bad">Not saved.</span> This skill was changed in the meantime. Everything you typed is still here.</p><span class="flex flex-wrap gap-1.5"><Button size="sm" variant="outline" @click="copy(edit.typed())">{{ copied ? 'Copied' : 'Copy my text' }}</Button><Button size="sm" variant="outline" @click="edit.dropping.value = true">Load the new version</Button></span></div>
      <Failed v-else :problem="problem" :busy="saving" what="Not saved. Your text is still here." @again="edit.save" />
      <p v-if="tooFull" role="status" class="text-[13px]" data-too-full>This text is too large for the browser to keep. Save it before you reload or close this page.</p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2"><Button type="submit" :form="`${id}-form`" :disabled="saving">Save</Button><Button variant="ghost" @click="edit.cancel">Cancel</Button><p v-if="!conflict" class="min-w-48 flex-1 text-muted-foreground text-xs">{{ skill ? `Makes version ${skill.version + 1}. Tasks that have started keep the old one.` : 'No agent uses it until you give it to one.' }}</p></div>
    </div>
    <Ask v-model:open="edit.dropping.value" title="Load the new version?" says="What you typed is dropped. Copy it first if you still need it." yes="Load it" harm :busy="skill?.version === kept.basedOn" @yes="edit.loadNew" />
    <Ask :open="leaving.asking.value" title="Leave without saving?" says="What you changed is not saved, and it is lost when you leave." yes="Leave" no="Stay here" harm @update:open="leaving.answer(false)" @yes="leaving.answer(true)" />
  </div>
</template>
