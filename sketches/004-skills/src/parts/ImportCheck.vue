<script setup lang="ts">
import { Button } from '@repo/shadcn-vue/components/ui/button'
import Head from '@web/parts/Head.vue'
import TextFile from '@web/parts/TextFile.vue'
import { bytes } from '@web/state/format'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { skillAt, skillsAt } from '../place'
import { byName, mainText, needsOf, nowOf, sampleImport as got, save, sizeOf } from '../skills'

/** Everything that would be saved, in full, and what Corpo did with the folder. Nothing is saved before the button. */
const router = useRouter()
const files = [{ path: 'SKILL.md', text: mainText(got.name, got) }, ...got.files]
const hidden = got.hidden.reduce((n, [, x]) => n + x, 0)
const needs = needsOf(got.files)
const there = computed(() => byName(got.name))
const total = bytes(files.reduce((n, f) => n + sizeOf(f.text), 0))
const box = ref<HTMLElement | null>(null)
const show = (path: string) => {
  const file = box.value?.querySelector<HTMLElement>(`[data-import-file="${path}"]`)
  file?.scrollIntoView({ block: 'start' })
  file?.focus({ preventScroll: true })
}
const keep = () => router.replace(skillAt(save({ name: got.name, description: got.description, body: got.body, files: got.files, form: [], broken: null }, there.value?.id ?? null).name))
const row = 'flex min-h-8 items-center gap-3 px-4 text-[13px] max-md:min-h-9'
</script>

<template>
  <div class="flex flex-col" data-import>
    <div ref="box" class="@container min-h-0 flex-1 overflow-y-auto">
      <header class="border-b px-4 py-3"><h2 class="font-semibold text-lg leading-6 tracking-tight">{{ got.name }}</h2><p class="text-[13px] text-muted-foreground leading-5">{{ got.description }}</p></header>
      <div class="grid @3xl:min-h-full @3xl:grid-cols-[minmax(0,1fr)_21rem] @6xl:grid-cols-[minmax(0,1fr)_27rem]">
        <aside class="@3xl:order-last @3xl:border-l @max-3xl:border-b" data-found>
          <section class="border-b bg-ask/[0.06] px-4 py-3" data-needs><h3 class="font-semibold text-sm">Corpo cannot do this yet</h3><p class="mt-0.5 text-[13px] text-muted-foreground">It wants to run <template v-for="([program, path], i) in needs" :key="path">{{ i ? ', ' : '' }}<span class="data">{{ path }}</span> with {{ program }}</template>. Agents can read the file, but not run it. They are told so.</p></section>
          <section class="border-b pb-2" data-hidden>
            <Head title="Invisible characters removed" as="h3" :count="hidden" />
            <p class="px-4 pb-1 text-[13px] text-muted-foreground">They can hide orders to an agent. The text here is without them.</p>
            <p v-for="[path, n] in got.hidden" :key="path" :class="row"><span class="data flex-1 truncate">{{ path }}</span><span class="data text-muted-foreground">{{ n }}</span></p>
          </section>
          <section class="border-b pb-2" data-left-out>
            <Head title="Left out" as="h3" :count="got.leftOut.length" note="They are not saved" />
            <p v-for="[path, why] in got.leftOut" :key="path" class="px-4 py-1 text-[13px]"><span class="data block truncate">{{ path }}</span><span class="block text-muted-foreground text-xs">{{ why[0]!.toUpperCase() + why.slice(1) }}</span></p>
          </section>
          <section class="pb-2">
            <Head title="Will be saved" as="h3" :count="files.length" :note="total" />
            <button v-for="f in files" :key="f.path" type="button" :class="[row, 'w-full text-left outline-none transition-colors hover:bg-foreground/[0.035] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:min-h-11!']" :aria-label="`Show ${f.path}`" data-jump @click="show(f.path)"><span class="data flex-1 truncate">{{ f.path }}</span><span class="data text-muted-foreground">{{ bytes(sizeOf(f.text)) }}</span></button>
          </section>
        </aside>
        <div class="space-y-4 p-4 max-md:p-3" data-all-text>
          <div v-for="f in files" :key="f.path" :data-import-file="f.path" tabindex="-1" class="scroll-mt-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"><TextFile :path="f.path" :text="f.text" :language="f.path.endsWith('.md') ? 'md' : undefined" /></div>
        </div>
      </div>
    </div>
    <div class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-t bg-background px-4 py-2.5" data-edit-bar><Button data-save @click="keep">Save</Button><Button variant="ghost" @click="router.replace(skillsAt())">Cancel</Button><p class="min-w-48 flex-1 text-muted-foreground text-xs">{{ there ? `You have ${got.name} already. This becomes version ${nowOf(there).nr + 1}, if something is different.` : 'A skill gives no rights, and no agent uses it until you switch it on.' }}</p></div>
  </div>
</template>
