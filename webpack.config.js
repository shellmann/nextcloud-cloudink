const webpack = require('webpack')
const webpackConfig = require('@nextcloud/webpack-vue-config')
const packageJson = require('./package.json')

// Parts loaded later (the file picker) are found next to the main script,
// wherever Nextcloud keeps the app (apps, custom_apps, a web root)
webpackConfig.output.publicPath = 'auto'

webpackConfig.optimization = {
	...webpackConfig.optimization,
	splitChunks: false,
}

webpackConfig.plugins.push(new webpack.DefinePlugin({
	__APP_VERSION__: JSON.stringify(packageJson.version),
}))

module.exports = webpackConfig
