import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import IconProvider from './src/utils/IconProvider';
import AuthProvider from './src/utils/AuthProvider';
import ErrorBoundary from './src/components/ErrorBoundary';
import { RootNavigator } from './src/navigation';
import { FocusProvider } from './src/components/FocusManager';

export default function App() {
  return (
    <ErrorBoundary>
      <FocusProvider>
        <IconProvider>
          <SafeAreaProvider>
            <StatusBar style="auto" />
            <AuthProvider>
              <RootNavigator />
            </AuthProvider>
          </SafeAreaProvider>
        </IconProvider>
      </FocusProvider>
    </ErrorBoundary>
  );
}