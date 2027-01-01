import { defineConfig } from '@playwright/test'
import base from '../../playwright.config.ts'

export default defineConfig({ ...base, testDir: '.', testMatch: /(pairs|settings|agents|skills|design|plugins|both|numbers)\.ts/, outputDir: '../../test-results/pairs', timeout: 120_000 })
