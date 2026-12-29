import type { AgentId } from '../state'
import { agents } from '../state'

/** Colours of the portraits. They belong to the people and their departments, never to state or action. */
export const looks: Record<string, { bg: string, skin: string, shade: string, top: string }> = {
  researcher: { bg: '#a7e3d6', skin: '#8d5a3c', shade: '#74472d', top: '#0f5f57' },
  pm: { bg: '#f8c9d4', skin: '#e9b48f', shade: '#d49a73', top: '#3b3f63' },
  designer: { bg: '#ffd0a1', skin: '#f3c9a9', shade: '#dfae8a', top: '#26262e' },
  engineer: { bg: '#d3c6fa', skin: '#c98f64', shade: '#b0784f', top: '#5b45b5' },
  writer: { bg: '#f5e08c', skin: '#6f4430', shade: '#593424', top: '#fbf6ea' },
  video: { bg: '#b3daf5', skin: '#d6a07a', shade: '#bd865f', top: '#e2553d' },
  analyst: { bg: '#cde3a8', skin: '#f1c8a6', shade: '#dcab86', top: '#33475b' },
  tester: { bg: '#ffc4b3', skin: '#5f3b29', shade: '#4b2d1e', top: '#2f6f8f' },
  support: { bg: '#c3d2f8', skin: '#dba67f', shade: '#c48c64', top: '#2c3a66' },
  custom: { bg: '#ddd8cc', skin: '#efc3a0', shade: '#d9a681', top: '#4d6b4f' },
}
export const deptColour: Record<string, string> = { Research: '#a7e3d6', Product: '#f8c9d4', Design: '#ffd0a1', Engineering: '#d3c6fa', Marketing: '#f5e08c', Everyone: '#d3dbe6' }
export const lookOf = (id: AgentId) => agents[id]?.look ?? id
export const colourOf = (id: AgentId) => looks[lookOf(id)]?.bg ?? '#ddd8cc'
