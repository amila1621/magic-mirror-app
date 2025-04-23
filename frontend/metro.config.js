// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// Add additional file extensions to be handled by Metro
config.resolver.sourceExts = ['jsx', 'js', 'ts', 'tsx', 'json'];

// Ensure Metro processes all files in node_modules
config.resolver.blockList = [/\/node_modules\/(?!react-native-reanimated)[^\/]+\/node_modules\/.*$/];

// Export the config
module.exports = config;