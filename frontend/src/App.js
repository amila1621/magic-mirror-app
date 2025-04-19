// Main App component for Fashion Insight App
import React, { useEffect, useState } from 'react';
import { StatusBar, Platform, LogBox, View, Text, StyleSheet } from 'react-native';
import { Provider } from 'react-redux';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import store from './store/store';
import AppNavigator from './navigation/AppNavigator';
import { NEUTRAL } from './constants/colors';

// Enable debugging and DevTools connection
if (__DEV__) {
  // Force enable debugging and DevTools
  console.log('Setting up DevTools connection...');
  try {
    // These lines ensure the DevTools can connect properly
    global.XMLHttpRequest = global.originalXMLHttpRequest || global.XMLHttpRequest;
    global.WebSocket = global.originalWebSocket || global.WebSocket;
    
    // Clear any caches that might interfere with DevTools
    if (typeof global.gc === 'function') {
      global.gc();
    }
  } catch (error) {
    console.warn('DevTools setup error:', error);
  }
}

// Ignore specific warnings that are expected
LogBox.ignoreLogs([
  'ViewPropTypes will be removed',
  'ColorPropType will be removed',
  'SurfaceRegistringBinding',
  'Failed to register',
  'Global was not installed',
  'Gesture',
  'Reanimated',
  'NativeEventEmitter',
  'source.uri should not be an empty string',
  'EventEmitter.removeListener'
]);

// Add startup debug logging
console.log('App starting...');

// Error boundary class component to catch rendering errors
class ErrorBoundary extends React.Component {
  state = { hasError: false, error: null };
  
  static getDerivedStateFromError(error) {
    console.error('ErrorBoundary caught error:', error);
    return { hasError: true, error };
  }
  
  componentDidCatch(error, errorInfo) {
    console.log('App Error:', error);
    console.log('Error Info:', errorInfo);
  }
  
  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Something went wrong</Text>
          <Text style={styles.errorMessage}>{this.state.error?.message || 'Unknown error'}</Text>
          <Text 
            style={styles.errorButton}
            onPress={() => this.setState({ hasError: false })}
          >
            Try Again
          </Text>
        </View>
      );
    }
    
    return this.props.children;
  }
}

/**
 * Root component of the Fashion Insight App
 * Sets up Redux, navigation, and other app-wide configuration
 */
const App = () => {
  const [isReady, setIsReady] = useState(false);
  
  // Setup platform-specific configuration
  useEffect(() => {
    console.log('App useEffect running...');
    
    // Set status bar configuration
    if (Platform.OS === 'android') {
      StatusBar.setBackgroundColor(NEUTRAL.LIGHTEST);
      StatusBar.setBarStyle('dark-content');
    }
    
    // Add a small delay to ensure proper initialization
    const timer = setTimeout(() => {
      console.log('Setting isReady to true...');
      setIsReady(true);
    }, 200);
    
    return () => clearTimeout(timer);
  }, []);

  if (!isReady) {
    console.log('App not ready yet, showing loading screen...');
    return (
      <View style={styles.loadingContainer}>
        <Text>Loading Fashion Insight...</Text>
      </View>
    );
  }

  console.log('App ready, rendering main components...');
  return (
    <ErrorBoundary>
      <Provider store={store}>
        <SafeAreaProvider>
          <AppNavigator />
        </SafeAreaProvider>
      </Provider>
    </ErrorBoundary>
  );
};

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: NEUTRAL.LIGHTEST
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
    color: 'red'
  },
  errorMessage: {
    marginBottom: 20,
    textAlign: 'center',
    color: '#333'
  },
  errorButton: {
    padding: 10,
    backgroundColor: '#2196F3',
    borderRadius: 5,
    color: 'white',
    fontWeight: 'bold'
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: NEUTRAL.LIGHTEST
  }
});

export default App;