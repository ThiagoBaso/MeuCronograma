// Expo's package refactor passes Windows backslashes to tinyglobby. Normalize
// its absolute patterns so prebuild can locate MainApplication and finish.
if (process.platform === 'win32') {
  const { createRequire } = require('node:module');
  const pluginRequire = createRequire(require.resolve('@expo/config-plugins/package.json'));
  const glob = pluginRequire('tinyglobby');
  const original = glob.globSync;
  glob.globSync = (patterns, options) => {
    const normalize = (value) => /^[A-Za-z]:\\/.test(value) ? value.replaceAll('\\', '/') : value;
    return original(Array.isArray(patterns) ? patterns.map(normalize) : normalize(patterns), options);
  };
}
