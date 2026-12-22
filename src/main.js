import { n, t } from '@nextcloud/l10n'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import router from './router.js'
import { announce } from './utils/tabs.js'

import '@nextcloud/dialogs/style.css'
import './styles/fonts.scss'
import './styles/theme.scss'

// So that other tabs leave the drafts of this one alone
announce()

const app = createApp(App)
app.config.globalProperties.t = t
app.config.globalProperties.n = n
app.use(createPinia())
app.use(router)
app.mount('#cloudink')
