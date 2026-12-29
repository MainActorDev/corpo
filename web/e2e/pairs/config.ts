import { defineConfig } from '@playwright/test'
import base from '../../playwright.config.ts'

export default defineConfig({ ...base, testDir: '.', testMatch: /(pairs|both|numbers)\.ts/, outputDir: '../../test-results/pairs', timeout: 120_000 })
