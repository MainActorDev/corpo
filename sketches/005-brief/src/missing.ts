// What the API of the app does not have yet, and the pages of this sketch need. The README lists it too.
import type { Read, ScheduleFields } from '../../../server/src/api-types.ts'

/** A plugin from the folder of approved plugins, as the page of a plugin needs it. Today PluginInfo knows only those in the code. */
export interface CataloguePlugin {
  id: string, name: string, version: string, publisher: string, about: string, installed: boolean
  skills: { id: string, name: string, description: string }[]
  /** Nothing of it starts by itself. The owner saves it as a schedule of a project, and that is off at first. */
  suggested: Omit<ScheduleFields, 'agentId' | 'timeZone'> | null
  needs: { id: string, name: string, why: string }[]
}
/** GET /api/catalogue */
export interface CatalogueAnswer extends Read { plugins: CataloguePlugin[] }
/** POST /api/catalogue/:id/install */
export interface InstallAnswer extends Read { installed: true }
