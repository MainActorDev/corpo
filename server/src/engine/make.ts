import { newId, type Store } from '../db/store.ts'

export interface NewAgent {
  name: string
  prompt: string
  /** Only a name to show while no saved model is chosen. */
  model: string
  maxOutputTokens: number
  /** One line for the coordinator, about what this agent does. */
  about?: string
  /** The name of an agent that Corpo makes itself. */
  builtin?: string
}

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

/** Only inside write(). */
export function makeAgent(store: Store, a: NewAgent): string {
  const id = newId()
  store.run('insert into agent(id,name,prompt,model,max_output_tokens,created_at,about,builtin) values(?,?,?,?,?,?,?,?)',
    id, a.name, a.prompt, a.model, a.maxOutputTokens, store.now(), a.about ?? '', a.builtin ?? null)
  return id
}
