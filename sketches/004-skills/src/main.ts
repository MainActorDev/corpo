import './server.ts'
import { createApp } from 'vue'
import Sketch from './Sketch.vue'
import { router } from './router.ts'
import { startAt } from './place.ts'
import './style.css'

startAt()
createApp(Sketch).use(router).mount('#app')
