import { recommendedJavascript } from '@nextcloud/eslint-config'

export default [
	...recommendedJavascript,
	{
		rules: {
			'no-console': ['error', { allow: ['error'] }],
		},
	},
	{
		files: ['src/views/**/*.vue'],
		rules: {
			'vue/multi-word-component-names': 'off',
		},
	},
]
