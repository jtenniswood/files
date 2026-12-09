module.exports = {
	presets: [
		// Vue CLI already configures preset-env, core-js and the matching
		// runtime helpers. A second provider can select an incompatible runtime.
		'@vue/cli-plugin-babel/preset',
		['@babel/preset-typescript', { ignoreExtensions: true }],
	],
}
