// What the skills change in the pages of the app: [the text there, the text in the sketch].
const script = '<script setup lang="ts">\n'
const use = (...lines) => [script, script + lines.join('\n') + '\n']

export const patches = {
  // The frame stands below the bar of the sketch.
  'App.vue': [['class="flex h-dvh overflow-hidden"', 'class="flex h-full overflow-hidden"']],
  'shell/AccountMenu.vue': [['const server = location.host', `const server = 'corpo.home.example'`]],
  // Design B: Skills is a place of its own.
  'shell/nav.ts': [
    [`import { BlocksIcon,`, `import { computed } from 'vue'\nimport { design } from '@sketch/place'\nimport { GraduationCapIcon, BlocksIcon,`],
    ['export const more = [', 'const all = ['],
    [`  { to: '/plugins/web-search'`, `  { to: '/skills', label: 'Skills', name: 'Skills', icon: GraduationCapIcon },\n  { to: '/plugins/web-search'`],
    ['export const isAt =', `export const more = computed(() => all.filter(x => design.value === 'b' || x.to !== '/skills'))\nexport const isAt =`],
  ],
  // Design A: Company has two tabs.
  'views/CompanyView.vue': [
    use(`import CompanyBar from '@sketch/parts/CompanyBar.vue'`),
    ['<BackBar title="Company">', '<CompanyBar tab="agents">'],
    ['</BackBar>', '</CompanyBar>'],
    [`import BackBar from '../shell/BackBar.vue'\n`, ''],
  ],
  'views/agent/AgentProfile.vue': [
    use(`import AgentSkills from '@sketch/parts/AgentSkills.vue'`),
    ['          <template v-if="!kept">\n            <section class="pb-2" data-name="Limits">', '          <AgentSkills :agent="a" />\n          <template v-if="!kept">\n            <section class="pb-2" data-name="Limits">'],
  ],
  'views/HireView.vue': [
    use(`import HireSkills from '@sketch/parts/HireSkills.vue'`, `import { giveHired, hireSkills, skillNames } from '@sketch/skills'`),
    ['          </section>\n        </div>\n\n        <aside class="@3xl:border-l', '          </section>\n          <HireSkills />\n        </div>\n\n        <aside class="@3xl:border-l'],
    ['<dd class="data [overflow-wrap:anywhere]" data-review-limits>{{ reviewLimits }}</dd></div>', '<dd class="data [overflow-wrap:anywhere]" data-review-limits>{{ reviewLimits }}</dd></div>\n            <div class="flex min-h-9 items-center px-4"><dt class="w-24 shrink-0 text-muted-foreground">Skills</dt><dd class="[overflow-wrap:anywhere]" data-review-skills>{{ skillNames(hireSkills) || \'None\' }}</dd></div>'],
    ['  const name = draft.name.trim()\n  kept.value = null', '  const name = draft.name.trim()\n  giveHired(made.agentId)\n  kept.value = null'],
  ],
  // The thread: a skill has its own icon, and an opened step leads to it.
  'parts/run/icons.ts': [
    ['import { CheckCircleIcon,', 'import { GraduationCapIcon, CheckCircleIcon,'],
    ['list_files: FolderIcon,', 'open_skill: GraduationCapIcon, list_files: FolderIcon,'],
  ],
  'parts/run/StepBody.vue': [
    use(`import OpenedSkill from '@sketch/parts/OpenedSkill.vue'`),
    ['    <RouterLink v-if="step.fileVersionId"', '    <OpenedSkill v-if="step.tool === \'open_skill\'" :step="step" />\n    <RouterLink v-if="step.fileVersionId"'],
  ],
}
