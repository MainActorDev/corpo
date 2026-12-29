import { defineConfig } from 'vitest/config'

// Tests start real processes and wait for a state, so a slow machine needs room. No test waits for a fixed time.
export default defineConfig({ test: { testTimeout: 120_000, hookTimeout: 60_000 } })
