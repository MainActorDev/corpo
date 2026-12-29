import type { AgentId } from './types'
import { computed, reactive } from 'vue'
import { log } from './log'

export const settings = reactive({
  email: 'owner@steward.example',
  twoStep: true,
  devices: [
    { id: 'mac', name: 'Mac, Chrome', kind: 'laptop', where: 'This device', seen: 'Now', here: true },
    { id: 'phone', name: 'Phone, Safari', kind: 'phone', where: 'Home network', seen: 'Yesterday, 18:40', here: false },
    { id: 'old', name: 'Windows PC, Edge', kind: 'laptop', where: 'Another city', seen: '12 days ago', here: false },
  ],
  phoneCode: '',
  workFrom: '08:00',
  workTo: '22:00',
  nightWork: true,
  models: [
    { id: 'zai', name: 'Z.ai', state: 'ok' as 'ok' | 'off', model: 'glm-5.4', use: 'All agents', context: '200k', address: 'api.z.ai', answer: '0.8 s', key: 'ends in 7Q2f', checked: '2 min ago', problem: '' },
    { id: 'openai', name: 'OpenAI', state: 'off' as 'ok' | 'off', model: 'gpt-5-mini', use: 'Backup when the main model is full', context: '400k', address: 'api.openai.com', answer: '', key: 'ends in m81A', checked: 'yesterday, 23:10', problem: 'The key was refused since yesterday, 23:10. Agents use the main model until you fix it.' },
  ],
  perTask: 15,
  perDay: 300,
  planStop: 80,
  atOnce: 3,
  asks: { send: true, online: true, delete: true, spend: true } as Record<string, boolean>,
  tell: {
    needs: { app: true, phone: true, mail: false },
    done: { app: true, phone: false, mail: false },
    limit: { app: true, phone: true, mail: false },
    problem: { app: true, phone: true, mail: true },
  } as Record<string, Record<string, boolean>>,
  quiet: true,
  secrets: [
    { name: 'ZAI_API_KEY', used: ['researcher', 'pm', 'designer', 'engineer', 'writer'] as AgentId[], scope: 'Calls to glm-5.4', added: '7 Dec', last: 'Now, live runs' },
    { name: 'OPENAI_API_KEY', used: [] as AgentId[], scope: 'Backup model', added: '7 Dec', last: 'Tue 23:10, refused' },
    { name: 'SITE_DEPLOY_KEY', used: ['engineer'] as AgentId[], scope: 'deploy, asks first', added: '9 Dec', last: 'Never' },
    { name: 'ANALYTICS_TOKEN', used: ['writer', 'pm'] as AgentId[], scope: 'Page analytics, read', added: '28 Dec', last: 'Today, 06:00' },
    { name: 'MAIL_PASSWORD', used: [] as AgentId[], scope: 'No agent yet', added: '16 Dec', last: 'Never' },
  ],
  textSize: 'normal',
  server: { version: '1.8.2', newer: '1.9.0', build: 'c41f7d9', since: '08:41:37', updating: false, backup: 'Today, 03:00', nextBackup: 'Tomorrow, 03:00', backingUp: false },
})
export const brokenModels = computed(() => settings.models.filter(m => m.state === 'off'))

/** The sample test: a key that starts with "sk-" and has 8 more characters works. */
export const keyWorks = (key: string) => /^sk-.{8,}$/.test(key.trim())
export const keyProblem = 'The provider refused this key. Copy all of it and try again.'
export function connectModel(id: string, key: string) {
  const m = settings.models.find(x => x.id === id)!
  Object.assign(m, { state: 'ok', key: `ends in ${key.trim().slice(-4)}`, checked: 'just now', problem: '' })
  log('you', 'you', `Connected ${m.name} again`, { to: '/settings/models' })
}
