import { sampleList } from './server.ts'
import { createApp } from 'vue'
import Sketch from './Sketch.vue'
import { router } from './router.ts'
import { startAt } from './place.ts'
import './style.css'

startAt()
createApp(Sketch).use(router).mount('#app')
// For check/numbers.mjs, which counts every number again.
Object.assign(window, { sampleList })
