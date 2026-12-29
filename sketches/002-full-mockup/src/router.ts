import { createRouter, createWebHashHistory } from 'vue-router'
import { ui } from './state'
import ActivityView from './views/ActivityView.vue'
import AgentView from './views/AgentView.vue'
import BoardView from './views/BoardView.vue'
import CompanyView from './views/CompanyView.vue'
import DecisionView from './views/DecisionView.vue'
import FilesView from './views/FilesView.vue'
import HireView from './views/HireView.vue'
import HomeView from './views/HomeView.vue'
import MoreView from './views/MoreView.vue'
import NeedsYouView from './views/NeedsYouView.vue'
import NewProjectView from './views/NewProjectView.vue'
import PluginsView from './views/PluginsView.vue'
import PluginView from './views/PluginView.vue'
import ProjectView from './views/ProjectView.vue'
import SettingsView from './views/SettingsView.vue'
import SetupView from './views/SetupView.vue'
import SignInView from './views/SignInView.vue'

// meta.focus hides the phone bottom bar. meta.bare hides the whole shell.
const focus = { focus: true }
export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: () => ui.signedIn ? '/home' : '/signin' },
    { path: '/signin', component: SignInView, meta: { bare: true } },
    { path: '/setup', component: SetupView, meta: { bare: true } },
    { path: '/home', component: HomeView },
    { path: '/needs', component: NeedsYouView },
    { path: '/projects', component: ProjectView, props: { project: 'landing' }, meta: { list: true } },
    { path: '/projects/new', component: NewProjectView, meta: focus },
    { path: '/projects/:project', component: ProjectView, props: true, meta: focus },
    { path: '/projects/:project/decide', component: DecisionView, props: true, meta: focus },
    { path: '/projects/:project/board', component: BoardView, props: true, meta: focus },
    { path: '/projects/:project/files', component: FilesView, props: true, meta: focus },
    { path: '/projects/:project/:thread', component: ProjectView, props: true, meta: focus },
    { path: '/company', component: CompanyView },
    { path: '/company/hire', component: HireView, meta: focus },
    { path: '/company/:agent', component: AgentView, props: true, meta: focus },
    { path: '/plugins', component: PluginsView },
    { path: '/plugins/:id', component: PluginView, props: true, meta: focus },
    { path: '/activity', component: ActivityView },
    { path: '/settings', component: SettingsView },
    { path: '/settings/:section', component: SettingsView, props: true, meta: focus },
    { path: '/more', component: MoreView },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})
