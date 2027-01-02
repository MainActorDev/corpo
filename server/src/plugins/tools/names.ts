// What a tool of a plugin is called for a model. Providers take letters, digits, "_" and "-", up to 64 of them.
import { createHash } from 'node:crypto'

/** For the name of a tool in plugin.json. With the longest id and the two lines between them it is never over 64. */
export const TOOL_NAME = /^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/
const LONGEST = 22

/**
 * An id with a dot, or a long one, is changed. Then a piece of its checksum stands behind a "_", which no id can have, so a
 * changed one is never the same as the id of another plugin.
 */
const short = (id: string): string => /^[a-z0-9-]+$/.test(id) && id.length <= LONGEST ? id
  : `${id.replaceAll('.', '-').slice(0, LONGEST - 9)}_${createHash('sha256').update(id).digest('hex').slice(0, 8)}`

export const fullName = (plugin: string, tool: string): string => `${short(plugin)}__${tool}`
