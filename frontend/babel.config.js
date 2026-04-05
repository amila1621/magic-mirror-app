module.exports = function(api) {
  api.cache(true);
  
  const plugins = [
    ['module:react-native-dotenv', {
      moduleName: '@env',
      path: '.env',
      blacklist: null,
      whitelist: [
        'API_BASE_URL',
        'FALLBACK_API_URL_1',
        'FALLBACK_API_URL_2',
        'LOCAL_NETWORK_URL_1',
        'LOCAL_NETWORK_URL_2',
        'AWS_PRIMARY_URL',
        'AWS_SECONDARY_URL',
        'NODE_ENV',
        'GOOGLE_WEB_CLIENT_ID',
        'GOOGLE_IOS_CLIENT_ID',
        'GOOGLE_ANDROID_CLIENT_ID',
        'REVENUECAT_IOS_KEY',
        'REVENUECAT_ANDROID_KEY'
      ],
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