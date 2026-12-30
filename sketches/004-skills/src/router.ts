import { createRouter } from 'vue-router'
import AgentView from '@web/views/AgentView.vue'
import CompanyView from '@web/views/CompanyView.vue'
import FilesView from '@web/views/FilesView.vue'
import HireView from '@web/views/HireView.vue'
import ProjectView from '@web/views/ProjectView.vue'
import { askWho, session } from '@web/state/session'
import ImportPage from './a/ImportPage.vue'
import ListPage from './a/ListPage.vue'
import SkillPage from './a/SkillPage.vue'
import WritePage from './a/WritePage.vue'
import LibraryView from './b/LibraryView.vue'
import Elsewhere from './Elsewhere.vue'
import { history, skillsAt } from './place.ts'

const focus = { focus: true } as const
export const router = createRouter({
  history,
  routes: [
    { path: '/', redirect: () => skillsAt() },
    { path: '/projects', component: ProjectView },
    { path: '/projects/new', component: Elsewhere },
    { path: '/projects/:project', component: ProjectView, props: true, meta: focus },
    { path: '/projects/:project/files', component: FilesView, props: true, meta: focus },
    { path: '/projects/:project/:thread', component: ProjectView, props: true, meta: focus },
    { path: '/company', component: CompanyView },
    // Design A
    { path: '/company/skills', component: ListPage },
    { path: '/company/skills/new', component: WritePage, meta: focus },
    { path: '/company/skills/import', component: ImportPage, meta: focus },
    { path: '/company/skills/:skill', component: SkillPage, props: true, meta: focus },
    { path: '/company/hire', component: HireView, meta: focus },
    { path: '/company/:agent', component: AgentView, props: true, meta: focus },
    // Design B: one page, whatever is open in it
    { path: '/skills', component: LibraryView },
    { path: '/skills/:skill/:part(agents)?', component: LibraryView, props: true, meta: focus },
    { path: '/:rest(.*)*', component: Elsewhere },
  ],
})
router.beforeEach(async () => { if (!session.known) await askWho() })
