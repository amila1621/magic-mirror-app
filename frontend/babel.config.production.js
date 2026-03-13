module.exports = function(api) {
  api.cache(true);
  
  const plugins = [
    'expo-router/babel',
    'react-native-reanimated/plugin',
  ];

  // Remove console.log statements in production builds
  if (process.env.NODE_ENV === 'production') {
    plugins.push('transform-remove-console');
  }

  return {
    presets: ['babel-preset-expo'],
    plugins: plugins,
  };
};