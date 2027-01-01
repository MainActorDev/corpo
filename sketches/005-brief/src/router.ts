import { createRouter } from 'vue-router'
import AgentView from '@web/views/AgentView.vue'
import CompanyView from '@web/views/CompanyView.vue'
import FilesView from '@web/views/FilesView.vue'
import HireView from '@web/views/HireView.vue'
import NeedsYouView from '@web/views/NeedsYouView.vue'
import NewProjectView from '@web/views/NewProjectView.vue'
import ProjectView from '@web/views/ProjectView.vue'
import SkillsView from '@web/views/SkillsView.vue'
import SkillView from '@web/views/SkillView.vue'
import { askWho, session } from '@web/state/session'
import SchedulesPage from './a/SchedulesPage.vue'
import BriefPage from './b/BriefPage.vue'
import Elsewhere from './Elsewhere.vue'
import HomePage from './HomePage.vue'
import PluginPage from './parts/PluginPage.vue'
import PluginsPage from './parts/PluginsPage.vue'
import { history } from './place.ts'

const focus = { focus: true } as const
export const router = createRouter({
  history,
  routes: [
    { path: '/', component: HomePage },
    // Design B: a brief has its own page. In design A it is read on Home.
    { path: '/briefs/:brief', component: BriefPage, props: true, meta: focus },
    { path: '/needs', component: NeedsYouView },
    { path: '/projects', component: ProjectView },
    { path: '/projects/new', component: NewProjectView, meta: focus },
    { path: '/projects/:project', component: ProjectView, props: true, meta: focus },
    { path: '/projects/:project/files', component: FilesView, props: true, meta: focus },
    // Design A: a tab, and a page for each schedule. In design B they are a panel of the project.
    { path: '/projects/:project/schedules/:which?', component: SchedulesPage, props: true, meta: focus },
    { path: '/projects/:project/:thread', component: ProjectView, props: true, meta: focus },
    { path: '/company', component: CompanyView },
    { path: '/company/hire', component: HireView, meta: focus },
    { path: '/company/skills', component: SkillsView },
    { path: '/company/skills/:skill(morning-brief)', component: SkillView, props: true, meta: focus },
    { path: '/company/skills/:rest(.*)', component: Elsewhere },
    { path: '/company/:agent', component: AgentView, props: true, meta: focus },
    { path: '/plugins', component: PluginsPage },
    { path: '/plugins/:id', component: PluginPage, props: true },
    { path: '/:rest(.*)*', component: Elsewhere },
  ],
})
router.beforeEach(async () => { if (!session.known) await askWho() })
