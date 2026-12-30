import { newId, type Store } from '../db/store.ts'

/** Only inside write(). */
export function makeProject(store: Store, name: string, goal: string): string {
  const id = newId()
  const chat = newId()
  const now = store.now()
  store.run('insert into project(id,name,goal,created_at) values(?,?,?,?)', id, name, goal, now)
  store.run('insert into thread(id,project_id,title,created_at) values(?,?,?,?)', chat, id, 'Project chat', now)
  store.run('update project set chat_thread_id=? where id=?', chat, id)
  store.event('project.created', { projectId: id })
  return id
}
