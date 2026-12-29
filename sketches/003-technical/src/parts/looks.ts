import type { AgentId } from '../state'
import { agents } from '../state'

export const lookOf = (id: AgentId) => agents[id]?.look ?? id
/** Greys for charts that split time by agent. Colour is kept for state. */
const greys = ['.85', '.62', '.44', '.3', '.18']
const order = ['researcher', 'pm', 'designer', 'engineer', 'writer']
export const shadeOf = (id: AgentId) => `hsl(var(--foreground) / ${greys[Math.max(0, order.indexOf(lookOf(id))) % greys.length]})`
