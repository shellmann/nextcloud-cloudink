import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	plugins: [vue()],
	test: {
		environment: 'jsdom',
		include: ['tests/js/**/*.spec.js'],
		// These load their own stylesheets, which only Vite understands, not Node
		server: { deps: { inline: [/@nextcloud\/(dialogs|vue)/] } },
	},
})
