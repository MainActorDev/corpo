import { createRouter, createWebHistory } from 'vue-router'
import { askWho, returnTo, session, whenOver } from './state/session.ts'
import AddPluginView from './views/AddPluginView.vue'
import AgentView from './views/AgentView.vue'
import CompanyView from './views/CompanyView.vue'
import DecisionView from './views/DecisionView.vue'
import FilesView from './views/FilesView.vue'
import HomeView from './views/HomeView.vue'
import HireView from './views/HireView.vue'
import ImportSkillView from './views/ImportSkillView.vue'
import NeedsYouView from './views/NeedsYouView.vue'
import NewProjectView from './views/NewProjectView.vue'
import NewSkillView from './views/NewSkillView.vue'
import NotFoundView from './views/NotFoundView.vue'
import PluginPageView from './views/PluginPageView.vue'
import PluginsView from './views/PluginsView.vue'
import PluginView from './views/PluginView.vue'
import ProjectView from './views/ProjectView.vue'
import SchedulesView from './views/SchedulesView.vue'
import SettingsView from './views/SettingsView.vue'
import SignInView from './views/SignInView.vue'
import SkillsView from './views/SkillsView.vue'
import SkillView from './views/SkillView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Without the shell and without a session. */
    bare?: true
    /** Hides the bar at the bottom of a phone. */
    focus?: true
  }
}

const focus = { focus: true } as const
export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: HomeView },
    { path: '/sign-in', component: SignInView, meta: { bare: true } },
    { path: '/needs', component: NeedsYouView },
    { path: '/projects', component: ProjectView },
    { path: '/projects/new', component: NewProjectView, meta: focus },
    { path: '/projects/:project', component: ProjectView, props: true, meta: focus },
    { path: '/projects/:project/files', component: FilesView, props: true, meta: focus },
    { path: '/projects/:project/decide/:decision', component: DecisionView, props: true, meta: focus },
    { path: '/projects/:project/schedules', component: SchedulesView, props: true, meta: focus },
    { path: '/projects/:project/schedules/new', component: SchedulesView, props: r => ({ project: r.params.project, which: 'new' }), meta: focus },
    { path: '/projects/:project/schedules/:which', component: SchedulesView, props: true, meta: focus },
    { path: '/projects/:project/:thread', component: ProjectView, props: true, meta: focus },
    { path: '/company', component: CompanyView },
    { path: '/company/hire', component: HireView, meta: focus },
    { path: '/company/skills', component: SkillsView },
    { path: '/company/skills/new', component: NewSkillView, meta: focus },
    { path: '/company/skills/import', component: ImportSkillView, meta: focus },
    { path: '/company/skills/:skill', component: SkillView, props: true, meta: focus },
    { path: '/company/:agent', component: AgentView, props: true, meta: focus },
    { path: '/plugins', component: PluginsView },
    { path: '/plugins/add', component: AddPluginView, meta: focus },
    { path: '/plugins/:id', component: PluginView, props: true },
    // See pluginAt.
    { path: '/plugins/:id/about', component: PluginView, props: true },
    { path: '/plugins/:id/page', component: PluginPageView, props: true },
    { path: '/settings', component: SettingsView },
    { path: '/settings/:section', component: SettingsView, props: true, meta: focus },
    { path: '/:rest(.*)*', component: NotFoundView },
  ],
})

/** The page came, but the server went away before it said who is signed in. Asks until it knows, then opens the page again. */
let asking: ReturnType<typeof setTimeout> | undefined
function askLater(): void {
  asking ??= setTimeout(async () => {
    asking = undefined
    if (!session.known) await askWho().catch(() => {})
    if (session.known) void router.replace({ path: router.currentRoute.value.fullPath, force: true })
    else askLater()
  }, 2000)
}

router.beforeEach(async to => {
  // Without an answer the page opens and says that the server is away.
  if (!session.known) await askWho().catch(askLater)
  if (to.meta.bare) return session.signedIn ? returnTo(to.query.to) : true
  if (session.known && !session.signedIn) return { path: '/sign-in', query: to.fullPath === '/' ? {} : { to: to.fullPath } }
  return true
})

whenOver(() => { void router.push({ path: '/sign-in', query: { to: router.currentRoute.value.fullPath, over: '1' } }) })
