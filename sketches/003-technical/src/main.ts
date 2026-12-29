import { createApp } from 'vue'
import App from './App.vue'
import { startDesign } from './design'
import { router } from './router'
import { setDark, startClock } from './state'
import { to } from './to'
import './style.css'

startClock()
setDark(true)
createApp(App).use(router).directive('to', to).mount('#app')
startDesign()
