<script setup lang="ts">
import type { CheckSkillAnswer, SkillSavedAnswer } from '../../../../server/src/api-types.ts'
import type { Chosen } from '../../state/skills'
import { Button } from '@repo/shadcn-vue/components/ui/button'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { announce } from '../../state/announce'
import { bytes } from '../../state/format'
import { changed } from '../../state/live'
import { useSending } from '../../state/sending'
import { manyLines, savedNote, skillTouches } from '../../state/skills'
import Failed from '../Failed.vue'
import Head from '../Head.vue'
import TextFile from '../TextFile.vue'
import NeedsNote from './NeedsNote.vue'

/** Everything that would be saved, in full, and what Corpo did with the folder. Nothing is saved before the button. */
const props = defineProps<{ got: CheckSkillAnswer, chosen: Chosen, checking: boolean }>()
const emit = defineEmits<{ check: [] }>()
const router = useRouter()
const blocked = computed(() => props.got.problems.filter(p => p.blocks))
const others = computed(() => props.got.problems.filter(p => !p.blocks))
const hidden = computed(() => props.got.removed.reduce((n, r) => n + r.count, 0))
const plain = computed(() => manyLines(props.got.files))
const total = computed(() => bytes(props.got.files.reduce((n, f) => n + f.size, 0)))
const more = computed(() => [
  ...props.chosen.modules ? [{ path: 'node_modules', why: 'code of other people. It was not looked at' }] : [],
  ...props.chosen.more ? [{ path: `${props.chosen.more} more`, why: 'hidden files' }] : [],
])
const leftOut = computed(() => [...props.got.leftOut, ...more.value])

const box = ref<HTMLElement | null>(null)
const title = ref<HTMLElement | null>(null)
onMounted(() => title.value?.focus({ preventScroll: true }))
function show(i: number) {
  const file = box.value?.querySelectorAll<HTMLElement>('[data-import-file]')[i]
  file?.scrollIntoView({ block: 'start' })
  file?.focus({ preventScroll: true })
}

const { busy, problem, send } = useSending('import-skill', true)
async function save() {
  const { existing, files, skill } = props.got
  const done = await send<SkillSavedAnswer>('/api/skills/import', { basedOn: existing?.version ?? null, files: files.map(({ path, text }) => ({ path, text })) })
  if (!done)
    return
  changed(skillTouches(done.skillId), done.asOf)
  announce(done.version === existing?.version ? 'Nothing was different, so there is no new version' : existing ? `Saved as version ${done.version}` : `${skill?.name} is saved`)
  await router.replace({ path: `/company/skills/${done.skillId}`, state: { note: savedNote(done, existing?.version ?? null) } })
}
/** When the skill was changed meanwhile, the owner must see first which version this becomes now. */
function again() {
  if (problem.value?.code !== 'changed')
    return void save()
  problem.value = null
  emit('check')
}
const row = 'flex min-h-8 items-center gap-3 px-4 text-[13px] max-md:min-h-9'
</script>

<template>
  <div class="flex flex-col" data-import>
    <div ref="box" class="@container min-h-0 flex-1 overflow-y-auto" data-scroll>
      <header class="border-b px-4 py-3 [overflow-wrap:anywhere]"><h2 ref="title" tabindex="-1" class="font-semibold text-lg leading-6 tracking-tight outline-none">{{ got.skill?.name ?? 'This is no skill yet' }}</h2><p class="text-[13px] text-muted-foreground leading-5">{{ got.skill?.description ?? 'Change the files, then choose them again.' }}</p></header>
      <section v-if="blocked.length" role="alert" class="border-b bg-bad/[0.07] px-4 py-3" data-blocked><h3 class="font-semibold text-sm">It cannot be saved like this</h3><p v-for="p in blocked" :key="p.text" class="mt-0.5 text-[13px] [overflow-wrap:anywhere]">{{ p.text }}</p></section>
      <div class="grid @3xl:min-h-full @3xl:grid-cols-[minmax(0,1fr)_21rem] @6xl:grid-cols-[minmax(0,1fr)_27rem]">
        <aside class="@3xl:order-last @3xl:border-l @max-3xl:border-b" data-found>
          <section v-if="others.length" class="border-b bg-ask/[0.06] px-4 py-3" data-problem><h3 class="font-semibold text-sm">Its settings cannot be read</h3><p v-for="p in others" :key="p.text" class="mt-0.5 text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{{ p.text }} Agents get the text, but no settings.</p></section>
          <NeedsNote v-if="got.needs.length" :needs="got.needs" />
          <section v-if="hidden" class="border-b pb-2" data-hidden>
            <Head title="Invisible characters removed" as="h3" :count="hidden" />
            <p class="px-4 pb-1 text-[13px] text-muted-foreground">They can hide orders to an agent. The text here is without them.</p>
            <p v-for="r in got.removed" :key="r.path" :class="row"><span class="data flex-1 truncate">{{ r.path }}</span><span class="data text-muted-foreground">{{ r.count }}</span></p>
          </section>
          <section v-if="leftOut.length" class="border-b pb-2" data-left-out>
            <Head title="Left out" as="h3" :count="got.leftOut.length + chosen.more + (chosen.modules ? 1 : 0)" note="They are not saved" />
            <p v-for="f in leftOut" :key="f.path" class="px-4 py-1 text-[13px]"><span class="data block truncate">{{ f.path }}</span><span class="block text-muted-foreground text-xs">{{ f.why[0]!.toUpperCase() + f.why.slice(1) }}</span></p>
          </section>
          <section v-if="got.files.length" class="pb-2">
            <Head :title="blocked.length ? 'Read' : 'Will be saved'" as="h3" :count="got.files.length" :note="total" />
            <button v-for="(f, i) in got.files" :key="f.path" type="button" :class="[row, 'w-full text-left outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11!']" :aria-label="`Show ${f.path}`" data-jump @click="show(i)"><span class="data flex-1 truncate">{{ f.path }}</span><span class="data text-muted-foreground">{{ bytes(f.size) }}</span></button>
          </section>
        </aside>
        <div class="space-y-4 p-4 max-md:p-3" data-all-text>
          <div v-for="f in got.files" :key="f.path" :data-import-file="f.path" tabindex="-1" class="scroll-mt-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"><TextFile :path="f.path" :text="f.text" :language="f.path.endsWith('.md') ? 'md' : undefined" :plain="plain" /></div>
        </div>
      </div>
    </div>
    <div class="shrink-0 space-y-2 border-t bg-background px-4 py-2.5" data-edit-bar>
      <Failed :problem="problem" :busy="busy || checking" what="Not saved." @again="again" />
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2"><Button v-if="!blocked.length" :disabled="busy || checking" data-save @click="save">Save</Button><Button variant="ghost" @click="router.replace('/company/skills')">Cancel</Button><p v-if="!blocked.length" class="min-w-48 flex-1 text-muted-foreground text-xs [overflow-wrap:anywhere]" data-becomes><template v-if="got.existing">You have <RouterLink :to="`/company/skills/${got.existing.id}`" target="_blank" class="open tap inline-flex items-center text-foreground">{{ got.existing.name }}<span class="sr-only"> in a new tab</span></RouterLink> already. This becomes version {{ got.existing.version + 1 }}, if something is different.</template><template v-else>A skill gives no rights, and no agent uses it until you give it to one.</template></p></div>
    </div>
  </div>
</template>
