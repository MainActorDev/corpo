import { createRouter } from 'vue-router'
import AgentView from '@web/views/AgentView.vue'
import CompanyView from '@web/views/CompanyView.vue'
import FilesView from '@web/views/FilesView.vue'
import HireView from '@web/views/HireView.vue'
import NeedsYouView from '@web/views/NeedsYouView.vue'
import NewProjectView from '@web/views/NewProjectView.vue'
import PluginsView from '@web/views/PluginsView.vue'
import PluginView from '@web/views/PluginView.vue'
import ProjectView from '@web/views/ProjectView.vue'
import SchedulesView from '@web/views/SchedulesView.vue'
import SettingsView from '@web/views/SettingsView.vue'
import SkillsView from '@web/views/SkillsView.vue'
import { askWho, session } from '@web/state/session'
import Elsewhere from './Elsewhere.vue'
import HomePage from './HomePage.vue'
import { history } from './place.ts'

const focus = { focus: true } as const
/** The addresses of web/src/router.ts. Only Home is new. */
export const router = createRouter({
  history,
  routes: [
    { path: '/', component: HomePage },
    { path: '/needs', component: NeedsYouView },
    { path: '/projects', component: ProjectView },
    { path: '/projects/new', component: NewProjectView, meta: focus },
    { path: '/projects/:project', component: ProjectView, props: true, meta: focus },
    { path: '/projects/:project/files', component: FilesView, props: true, meta: focus },
    { path: '/projects/:project/schedules', component: SchedulesView, props: true, meta: focus },
    { path: '/projects/:project/schedules/new', component: SchedulesView, props: r => ({ project: r.params.project, which: 'new' }), meta: focus },
    { path: '/projects/:project/schedules/:which', component: SchedulesView, props: true, meta: focus },
    { path: '/projects/:project/:thread', component: ProjectView, props: true, meta: focus },
    { path: '/company', component: CompanyView },
    { path: '/company/hire', component: HireView, meta: focus },
    { path: '/company/skills', component: SkillsView },
    { path: '/company/skills/:rest(.*)', component: Elsewhere },
    { path: '/company/:agent', component: AgentView, props: true, meta: focus },
    { path: '/plugins', component: PluginsView },
    { path: '/plugins/:id', component: PluginView, props: true },
    { path: '/settings', component: SettingsView },
    { path: '/settings/:section', component: SettingsView, props: true, meta: focus },
    { path: '/:rest(.*)*', component: Elsewhere },
  ],
})
router.beforeEach(async () => { if (!session.known) await askWho().catch(() => {}) })
