// A data folder as stage 3 left it: a saved z.ai key, a project, and work that was cut in the middle.
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { MIGRATIONS } from '../../src/db/migrations.ts'
import { openDatabase } from '../../src/db/open.ts'
import { purposeOfProvider } from '../../src/models/store.ts'
import { openVault } from '../../src/secrets.ts'
import { tempDir } from './setup.ts'

export const OLD_ZAI_KEY = 'planted-old-zai-key-77e1'

/** Layout 3 is before the choice of a search service, 4 is the last one before AI providers, 5 the last one before the Designer, 8 the last one before versions of agents, 9 the last one before skills, 10 the last one before backup models, 11 the last one before briefs, 12 the last one before schedules, 13 the last one before plugins from folders, 14 the last one before plugins from files. */
export function oldFolder({ layout = 3, key = true }: { layout?: 3 | 4 | 5 | 8 | 9 | 10 | 11 | 12 | 13 | 14; key?: boolean } = {}) {
  const dataDir = tempDir()
  const keyFile = join(dataDir, 'master.key')
  writeFileSync(keyFile, randomBytes(32))
  const vault = openVault(keyFile, false)
  const db = openDatabase(join(dataDir, 'corpo.db'), MIGRATIONS.slice(0, layout))
  const json = (m: object) => JSON.stringify(m)
  db.exec(`
    insert into project(id,name,goal,created_at) values('p','Landing page','',1);
    insert into thread(id,project_id,title,created_at) values('chat','p','Project chat',1),('h','p','Write',2);
    update project set chat_thread_id='chat';
    insert into agent(id,name,prompt,model,max_output_tokens,created_at,about,builtin) values
      ('co','Coordinator','You are the coordinator.','glm-5.4',8000,1,'x','coordinator'),
      ('pm','Product Manager','You are the Product Manager of before.','glm-5.4',32000,1,'x','product-manager');
    insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at)
      values('t','p','h','pm','Write','Write it.','working',1800000,1000000,1000000,2,2);
    insert into run(id,task_id,state,boot_id,claims,stalled_starts,marked_at,queued_at,started_at) values('r','t','working','gone',1,1,5,4,5);`)
  const message = db.prepare('insert into message(task_id,seq,run_id,kind,body,created_at) values(?,?,?,?,?,?)')
  message.run('t', 1, 'r', 'opening', json({ role: 'user', content: 'Your task: Write\n\nWrite it.' }), 5)
  message.run('t', 2, 'r', 'model', json({ role: 'assistant', content: null, tool_calls: [{ id: 'call_0', type: 'function', function: { name: 'list_files', arguments: '{}' } }] }), 6)
  message.run('t', 3, 'r', 'tool', json({ role: 'tool', tool_call_id: 'call_0', content: '{"given":[],"project":[]}' }), 7)
  db.exec(`insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,tokens_in,tokens_cached,tokens_out,created_at,closed_at,after_seq,message_seq,finish)
    values('r','t','glm-5.4','2026-12-29','settled',1840,1100,5000,1000,0,100,5,6,1,2,'tool_calls')`)
  if (layout >= 5) {
    const address = 'https://api.z.ai/api/paas/v4'
    db.prepare(`insert into provider(id,name,format,address,key_header,sealed,key_added_at,created_at) values('zai','z.ai','openai',?,'bearer',?,3,3)`)
      .run(address, vault.seal(purposeOfProvider({ id: 'zai', format: 'openai', address }), Buffer.from(OLD_ZAI_KEY)))
    db.exec(`
      insert into model(id,provider_id,model,name,context_tokens,max_output_tokens,price_in,price_cached,price_out,created_at) values('m','zai','glm-5.4','GLM-5.4',1000000,131072,1400000,260000,4400000,3);
      insert into setting(key,value) values('default_model','"m"');
      insert into thread(id,project_id,title,created_at) values('h2','p','Ask',3);
      insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at)
        values('t2','p','h2','pm','Ask','Ask it.','needs_you',1800000,1000000,1000000,3,3);
      insert into run(id,task_id,state,claims,queued_at,ended_at) values('r2','t2','asked',1,4,5);
      insert into question(id,task_id,run_id,kind,reason,text,choices,detail,created_at,answer,closed_at) values
        ('q1','t2','r2','agent','agent','First?','[]','{}',6,'Yes',7),('q2','t2','r2','agent','agent','Second?','[{"id":"Red","label":"Red"}]','{}',8,null,null);`)
    message.run('t2', 1, 'r2', 'opening', json({ role: 'user', content: 'Your task: Ask\n\nAsk it.' }), 5)
  } else if (key) db.prepare(`insert into secret(name,sealed,added_at,last_used_at) values('zai',?,3,4)`).run(vault.seal('secret.zai', Buffer.from(OLD_ZAI_KEY)))
  if (layout >= 9) db.exec(`
    insert into agent_version(id,agent_id,nr,name,about,prompt,department,max_output_tokens,created_at) select 'first-' || id, id, 1, name, about, prompt, '', max_output_tokens, created_at from agent;
    update task set agent_version_id='first-' || agent_id;`)
  db.close()
  return { dataDir, keyFile }
}
