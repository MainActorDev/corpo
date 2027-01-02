/** The page about a plugin. "add" is a name that a plugin can have, and at that address one is chosen. */
export const pluginAt = (id: string): string => id === 'add' ? '/plugins/add/about' : `/plugins/${id}`
