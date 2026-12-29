import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Never CORPO_DATA_DIR: the demo must not write into real data, and a reset must not remove it. */
export const demoPaths = (): { dataDir: string } =>
  ({ dataDir: resolve(fileURLToPath(new URL('../../', import.meta.url)), process.env.CORPO_DEMO_DIR || 'data-demo') })
