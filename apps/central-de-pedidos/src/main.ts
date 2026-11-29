import { createApp } from 'vue'
import App from './App.vue'
import { flags } from './flags'
import './style.css'

createApp(App).use(flags).mount('#app')
