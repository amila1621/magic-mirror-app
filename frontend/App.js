// App.js - Root entry point for Fashion Insight App
import { Platform } from 'react-native';

// Import DevTools setup early
import './src/utils/devToolsSetup';

// Only import gesture handler on native platforms, not on web
if (Platform.OS !== 'web') {
  require('react-native-gesture-handler');
}

import { registerRootComponent } from 'expo';
import App from './src/App';

// Register the app component
registerRootComponent(App);