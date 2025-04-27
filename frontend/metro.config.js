// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Add additional file extensions to be handled by Metro
config.resolver.sourceExts = ['jsx', 'js', 'ts', 'tsx', 'json'];

// Make sure Metro can find all necessary files
config.watchFolders = [
  path.resolve(__dirname, 'node_modules'),
];

// Update blocklist to be less restrictive
config.resolver.blockList = [
  /.*\.git\/.*/,
  /.*android\/build\/.*/,
  /.*ios\/build\/.*/,
];

// Configure environment variables to be inlined
config.transformer = {
  ...config.transformer,
  babelTransformerPath: require.resolve('metro-react-native-babel-transformer'),
  minifierConfig: {
    keep_classnames: true,
    keep_fnames: true,
    mangle: {
      keep_classnames: true,
      keep_fnames: true,
    },
  },
};

// Ensure Metro cache is properly configured
config.cacheStores = [
  // Use default cache stores
];

// Export the config
module.exports = config;