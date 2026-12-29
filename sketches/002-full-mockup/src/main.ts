import { createApp } from 'vue'
import App from './App.vue'
import { startDesign } from './design'
import { router } from './router'
import { startClock } from './state'
import { to } from './to'
import './style.css'

startClock()
createApp(App).use(router).directive('to', to).mount('#app')
startDesign()
