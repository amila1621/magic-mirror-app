module.exports = function(api) {
  api.cache(true);
  
  const plugins = [
    'transform-inline-environment-variables',
    ['module:react-native-dotenv', {
      moduleName: '@env',
      path: '.env',
      blacklist: null,
      whitelist: null,
      safe: false,
      allowUndefined: true
    }]
  ];

  // Remove console statements in production builds for security
  if (process.env.NODE_ENV === 'production') {
    plugins.push(['babel-plugin-transform-remove-console', { exclude: ['error'] }]);
  }

  return {
    presets: ['babel-preset-expo'],
    plugins: plugins,
  };
};