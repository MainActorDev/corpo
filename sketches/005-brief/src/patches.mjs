// What the brief changes in the pages of the app: [the text there, the text in the sketch].
const script = '<script setup lang="ts">\n'
const use = (...lines) => [script, script + lines.join('\n') + '\n']

export const patches = {
  // The frame stands below the bar of the sketch. A paused schedule counts as something that needs the owner.
  'App.vue': [
    use(`import { useNews } from '@sketch/state'`),
    ['class="flex h-dvh overflow-hidden"', 'class="flex h-full overflow-hidden"'],
    ['const open = computed(() => questions.data?.questions.length ?? 0)', 'const { paused } = useNews()\nconst open = computed(() => (questions.data?.questions.length ?? 0) + paused.value.length)'],
  ],
  'shell/AccountMenu.vue': [['const server = location.host', `const server = 'corpo.home.example'`]],
  // Home is the first place in the menu. In design B a brief belongs to it.
  'shell/nav.ts': [
    ['import { BlocksIcon,', 'import { HouseIcon, BlocksIcon,'],
    [`  { to: '/needs'`, `  { to: '/', label: 'Home', icon: HouseIcon },\n  { to: '/needs'`],
    ['=> path === item.to ||', `=> path === item.to || item.to === '/' && path.startsWith('/briefs/') ||`],
  ],
  'shell/BottomBar.vue': [['grid-cols-3', 'grid-cols-4']],
  // Design A: a third tab. Design B: a button that opens the panel, and on a phone, where the panel has the whole page, a tab too.
  'views/project/ProjectBar.vue': [
    use(`import { design, schedulesAt } from '@sketch/place'`, `import { CalendarClockIcon } from '@lucide/vue'`, `import { computed } from 'vue'`, `import { useRoute } from 'vue-router'`),
    [`tab?: 'chat' | 'files' }`, `tab?: 'chat' | 'files' | 'schedules' }`],
    [`const tabs = [['chat', 'Chat', ''], ['files', 'Files', '/files']] as const`, `const route = useRoute()\nconst tabs = computed(() => [['chat', 'Chat', ''], ['files', 'Files', '/files'], ...design.value === 'a' ? [['schedules', 'Schedules', '/schedules']] : phone.value ? [['schedules', 'Schedules', '?schedule=all']] : []] as [string, string, string][])`],
    ['<slot name="team" />', '<slot name="team" /><Button v-if="design === \'b\' && !phone && project && !route.query.schedule" size="sm" variant="ghost" as-child><RouterLink :to="schedulesAt(project)" data-open-schedules><CalendarClockIcon class="size-3.5" />Schedules</RouterLink></Button>'],
  ],
  // Design B: the schedules stand where a thread stands, and never together with one.
  'views/ProjectView.vue': [
    use(`import SchedulePanel from '@sketch/b/SchedulePanel.vue'`),
    [`const menu = ref(false)`, `const menu = ref(false)\nconst panel = computed(() => !props.thread && typeof route.query.schedule === 'string' ? route.query.schedule : '')`],
    [`thread && roomForPanel ? 'w-58'`, `(thread || panel) && roomForPanel ? 'w-58'`],
    ['class="mr-1 hidden gap-1 md:flex"', 'class="mr-1 hidden shrink-0 gap-1 md:flex"'],
    [`v-if="!thread || roomForPanel || missing"`, `v-if="!(thread || panel) || roomForPanel || missing"`],
    [`    <Sheet v-if="!roomForSidebar"`, `    <aside v-if="panel && !missing" :class="roomForPanel ? 'w-[clamp(28rem,43.5cqw,44rem)] shrink-0 border-l' : 'flex-1'"><SchedulePanel :project="project" :which="panel" :alone="!roomForPanel" /></aside>\n    <Sheet v-if="!roomForSidebar"`],
    [`// Only a change of state is said aloud`, `watch(panel, async (now, before) => {\n  if (now || !before)\n    return\n  await nextTick()\n  document.querySelector<HTMLElement>('[data-open-schedules], [aria-label=Project] [aria-current=page]')?.focus({ preventScroll: true })\n})\n// Only a change of state is said aloud`],
  ],
  'views/NeedsYouView.vue': [
    use(`import { useNews } from '@sketch/state'`, `import NeedsPaused from '@sketch/parts/NeedsPaused.vue'`),
    ['const answer = useAnswer', 'const { paused } = useNews()\nconst answer = useAnswer'],
    ['{{ open.length }}</span>', '{{ open.length + paused.length }}</span>'],
    ['      <div v-if="open.length" class="divide-y border-b">', '      <NeedsPaused />\n      <div v-if="open.length" class="divide-y border-b">'],
    ['<div v-else class="flex items-center gap-2 px-4 py-4', '<div v-else-if="!paused.length" class="flex items-center gap-2 px-4 py-4'],
  ],
  // A name of 60 letters without a space runs out of the chat when a panel is open. The app has this today.
  'parts/AgentMessage.vue': [['<span class="font-semibold text-[13px]">{{ name }}', '<span class="truncate font-semibold text-[13px]">{{ name }}'], ['<span class="data text-muted-foreground">{{ time }}', '<span class="data shrink-0 text-muted-foreground">{{ time }}']],
  // A sheet of paper with a headline and two columns.
  'parts/PluginMark.vue': [[`    <g v-else stroke="currentColor"`, `    <g v-else-if="id === 'morning-brief'" stroke="currentColor" stroke-width="2.800"><rect x="12" y="11" width="24" height="26" rx="2.500" /><path d="M17 18h14" stroke-width="4" /><path d="M17 25h5M17 31h5M27 25h4M27 31h4" /></g>\n    <g v-else stroke="currentColor"`]],
}
