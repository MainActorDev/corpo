// What the dashboard changes in the pages of the app: [the text there, the text in the sketch].
const zone = `timeZone: 'Asia/Jakarta'`

export const patches = {
  // The frame stands below the bar of the sketch.
  'App.vue': [['class="flex h-dvh overflow-hidden"', 'class="flex h-full overflow-hidden"']],
  'shell/AccountMenu.vue': [['const server = location.host', `const server = 'corpo.home.example'`]],
  'views/SettingsView.vue': [['const server = location.host', `const server = 'corpo.home.example'`]],
  // All times follow the time zone of the limits. Today the app takes the one of the browser, so the two can differ.
  'state/format.ts': [
    [`{ hour: '2-digit', minute: '2-digit' }`, `{ hour: '2-digit', minute: '2-digit', ${zone} }`],
    [`{ weekday: 'long', day: 'numeric', month: 'long' }`, `{ weekday: 'long', day: 'numeric', month: 'long', ${zone} }`],
    [`{ day: 'numeric', month: 'short' }`, `{ day: 'numeric', month: 'short', ${zone} }`],
    [`const [then, today] = [new Date(at), new Date(serverNow())]`, `const [then, today] = [at, serverNow()].map(n => new Date(new Date(n).toLocaleString('en-US', { ${zone} }))) as [Date, Date]`],
  ],
  // `short` is the form on Home: the field for an own answer opens with a button. The day stands beside the time, because a question can be days old.
  'parts/QuestionCard.vue': [
    [`plain?: boolean }>()`, `plain?: boolean, short?: boolean }>()`],
    [`import { timeOf } from '../state/format'`, `import { when } from '../state/format'`],
    [`asked {{ timeOf(question.createdAt) }}`, `asked {{ when(question.createdAt) }}`],
    [`const trying = ref('')`, `const trying = ref('')\nconst writing = ref(false)\nconst field = ref<{ $el: HTMLElement } | null>(null)\nasync function write() {\n  writing.value = true\n  await nextTick()\n  field.value?.$el.focus()\n}`],
    [`import { computed, ref } from 'vue'`, `import { computed, nextTick, ref } from 'vue'`],
    [`'flex flex-col p-4'`, `short ? 'flex flex-col px-4 py-3' : 'flex flex-col p-4'`],
    [`class="size-8" />`, `:class="short ? 'size-6 self-start' : 'size-8'" />`],
    [`<h3 class="whitespace-pre-wrap text-balance font-semibold text-base leading-5 [overflow-wrap:anywhere]">`, `<h3 :class="['whitespace-pre-wrap font-semibold leading-5 [overflow-wrap:anywhere]', short ? 'line-clamp-4 text-sm' : 'text-balance text-base']">`],
    [`class="open tap inline-flex items-center font-sans text-foreground">{{ question.threadTitle }}`, `:class="['open tap inline-flex items-center font-sans text-foreground', short && 'line-clamp-2']">{{ question.threadTitle }}`],
    [`<div v-if="question.choices.length" class="mt-3 flex flex-wrap gap-2"`, `<div v-if="question.choices.length" :class="['flex flex-wrap gap-2', short ? 'mt-2.5 pl-9 max-md:pl-0' : 'mt-3']"`],
    // A choice with a long word runs out of its button. The app has this today.
    [`whitespace-normal py-1 text-left"`, `whitespace-normal py-1 text-left [overflow-wrap:anywhere]"`],
    [`        <Button v-if="needsModel"`, `        <Button v-if="short && freely && !writing && !own" variant="ghost" data-write @click="write">Write an answer</Button>\n        <Button v-if="needsModel"`],
    [`<form v-if="freely" class="mt-3 flex`, `<form v-if="freely && (!short || writing || own || !question.choices.length)" :class="short && 'md:pl-9'" class="mt-3 flex`],
    [`<Textarea v-model="own"`, `<Textarea ref="field" v-model="own"`],
  ],
}
